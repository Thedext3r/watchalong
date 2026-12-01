export interface GeoLocation {
  city: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  isLocal?: boolean;
}

export interface TrafficLocation extends GeoLocation {
  key: string;
  activeCount: number;
  visitCount: number;
  lastSeen: number;
}

export interface TrafficSummary {
  activeSockets: number;
  totalVisits: number;
  locations: TrafficLocation[];
}

interface ActiveSocket {
  ip: string;
  geo: GeoLocation;
  connectedAt: number;
}

interface VisitRecord {
  ip: string;
  geo: GeoLocation;
  count: number;
  lastSeen: number;
}

const LOCAL_GEO: GeoLocation = {
  city: "Localhost",
  country: "Local Network",
  countryCode: "LOC",
  lat: 0,
  lon: 0,
  isLocal: true,
};

const VISIT_TTL_MS = 24 * 3600_000;
const MAX_GEO_CACHE = 2000;
const MAX_VISITS = 1000;

function normalizeIp(raw: string): string {
  const s = (raw || "").trim();
  if (s.startsWith("::ffff:")) return s.slice(7);
  return s;
}

function isPrivateIp(ip: string): boolean {
  if (!ip || ip === "unknown" || ip === "::1" || ip === "127.0.0.1") return true;
  if (ip.startsWith("10.") || ip.startsWith("192.168.") || ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:")) {
    return true;
  }
  const m = ip.match(/^172\.(\d+)\./);
  if (m) {
    const second = Number(m[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export class TrafficTracker {
  private geoCache = new Map<string, GeoLocation>();
  private inflight = new Map<string, Promise<GeoLocation>>();
  private activeSockets = new Map<string, ActiveSocket>();
  private visits = new Map<string, VisitRecord>();

  async resolveIpGeo(rawIp: string): Promise<GeoLocation> {
    return this.resolveGeo(rawIp);
  }

  private async resolveGeo(rawIp: string): Promise<GeoLocation> {
    const ip = normalizeIp(rawIp);
    if (isPrivateIp(ip)) return LOCAL_GEO;

    const cached = this.geoCache.get(ip);
    if (cached) return cached;

    const pending = this.inflight.get(ip);
    if (pending) return pending;

    const lookup = (async (): Promise<GeoLocation> => {
      try {
        const res = await fetch(`https://get.geojs.io/v1/ip/geo/${encodeURIComponent(ip)}.json`, {
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) throw new Error(`geo ${res.status}`);
        const data = (await res.json()) as {
          city?: string;
          country?: string;
          country_code?: string;
          latitude?: string;
          longitude?: string;
        };
        const lat = Number(data.latitude);
        const lon = Number(data.longitude);
        const geo: GeoLocation = {
          city: (data.city || "").trim() || "Unknown",
          country: (data.country || "").trim() || "Unknown",
          countryCode: (data.country_code || "").trim().toUpperCase() || "??",
          lat: Number.isFinite(lat) ? lat : 0,
          lon: Number.isFinite(lon) ? lon : 0,
        };
        if (this.geoCache.size >= MAX_GEO_CACHE) {
          const firstKey = this.geoCache.keys().next().value;
          if (firstKey) this.geoCache.delete(firstKey);
        }
        this.geoCache.set(ip, geo);
        return geo;
      } catch {
        return {
          city: "Unknown",
          country: "Unknown",
          countryCode: "??",
          lat: 0,
          lon: 0,
        };
      } finally {
        this.inflight.delete(ip);
      }
    })();

    this.inflight.set(ip, lookup);
    return lookup;
  }

  recordHttpHit(rawIp: string) {
    const ip = normalizeIp(rawIp);
    if (!ip || ip === "unknown") return;
    const now = Date.now();
    const existing = this.visits.get(ip);
    if (existing) {
      existing.count += 1;
      existing.lastSeen = now;
      return;
    }

    if (this.visits.size >= MAX_VISITS) {
      this.pruneVisits(now);
      if (this.visits.size >= MAX_VISITS) {
        const oldest = this.visits.keys().next().value;
        if (oldest) this.visits.delete(oldest);
      }
    }

    const record: VisitRecord = { ip, geo: LOCAL_GEO, count: 1, lastSeen: now };
    if (!isPrivateIp(ip)) {
      record.geo = this.geoCache.get(ip) ?? {
        city: "Resolving…",
        country: "Unknown",
        countryCode: "??",
        lat: 0,
        lon: 0,
      };
      void this.resolveGeo(ip).then((geo) => {
        record.geo = geo;
      });
    }
    this.visits.set(ip, record);
  }

  trackSocket(socketId: string, rawIp: string) {
    const ip = normalizeIp(rawIp);
    const entry: ActiveSocket = {
      ip,
      geo: isPrivateIp(ip) ? LOCAL_GEO : (this.geoCache.get(ip) ?? LOCAL_GEO),
      connectedAt: Date.now(),
    };
    this.activeSockets.set(socketId, entry);
    this.recordHttpHit(ip);
    if (!isPrivateIp(ip)) {
      void this.resolveGeo(ip).then((geo) => {
        const current = this.activeSockets.get(socketId);
        if (current) current.geo = geo;
      });
    }
  }

  untrackSocket(socketId: string) {
    this.activeSockets.delete(socketId);
  }

  private pruneVisits(now = Date.now()) {
    for (const [ip, v] of this.visits) {
      if (now - v.lastSeen > VISIT_TTL_MS) this.visits.delete(ip);
    }
  }

  getSummary(): TrafficSummary {
    const now = Date.now();
    this.pruneVisits(now);

    const byLoc = new Map<string, TrafficLocation>();
    const locKey = (g: GeoLocation) => `${g.countryCode}|${g.city}|${g.lat.toFixed(1)}|${g.lon.toFixed(1)}`;

    for (const s of this.activeSockets.values()) {
      const key = locKey(s.geo);
      const cur = byLoc.get(key);
      if (cur) {
        cur.activeCount += 1;
        cur.lastSeen = Math.max(cur.lastSeen, s.connectedAt);
      } else {
        byLoc.set(key, {
          ...s.geo,
          key,
          activeCount: 1,
          visitCount: 0,
          lastSeen: s.connectedAt,
        });
      }
    }

    let totalVisits = 0;
    for (const v of this.visits.values()) {
      totalVisits += v.count;
      const key = locKey(v.geo);
      const cur = byLoc.get(key);
      if (cur) {
        cur.visitCount += v.count;
        cur.lastSeen = Math.max(cur.lastSeen, v.lastSeen);
      } else {
        byLoc.set(key, {
          ...v.geo,
          key,
          activeCount: 0,
          visitCount: v.count,
          lastSeen: v.lastSeen,
        });
      }
    }

    const locations = [...byLoc.values()].sort(
      (a, b) => b.activeCount - a.activeCount || b.visitCount - a.visitCount || b.lastSeen - a.lastSeen,
    );

    return {
      activeSockets: this.activeSockets.size,
      totalVisits,
      locations,
    };
  }
}
