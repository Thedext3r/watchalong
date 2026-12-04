import type { RoomStore } from "./store.js";

export interface BannedIp {
  ip: string;
  reason: string;
  bannedAt: number;
  expiresAt: number | null;
}

interface PersistedModeration {
  maintenanceMode: boolean;
  bannedIps: BannedIp[];
}

const STORAGE_KEY = "couch:admin:moderation";

class ModerationStore {
  private store: RoomStore | null = null;
  private bans = new Map<string, BannedIp>();
  maintenanceMode = false;

  async init(store: RoomStore) {
    this.store = store;
    if (!store.getJson) return;
    const saved = await store.getJson<PersistedModeration>(STORAGE_KEY);
    if (saved && typeof saved === "object") {
      this.maintenanceMode = Boolean(saved.maintenanceMode);
      if (Array.isArray(saved.bannedIps)) {
        for (const entry of saved.bannedIps) {
          if (entry && typeof entry.ip === "string") {
            this.bans.set(entry.ip, entry);
          }
        }
      }
      this.prune();
    }
  }

  private async save() {
    if (!this.store?.setJson) return;
    try {
      await this.store.setJson<PersistedModeration>(STORAGE_KEY, {
        maintenanceMode: this.maintenanceMode,
        bannedIps: [...this.bans.values()],
      });
    } catch {
      /* ignore */
    }
  }

  private prune(now = Date.now()) {
    let changed = false;
    for (const [ip, entry] of this.bans) {
      if (entry.expiresAt !== null && now >= entry.expiresAt) {
        this.bans.delete(ip);
        changed = true;
      }
    }
    if (changed) void this.save();
  }

  setMaintenanceMode(enabled: boolean) {
    this.maintenanceMode = enabled;
    void this.save();
  }

  isBanned(rawIp: string): BannedIp | null {
    const ip = (rawIp || "").trim().replace(/^::ffff:/, "");
    if (!ip || ip === "unknown") return null;
    this.prune();
    return this.bans.get(ip) ?? null;
  }

  ban(rawIp: string, reason = "Abuse / spam", durationMinutes?: number | null): BannedIp {
    const ip = (rawIp || "").trim().replace(/^::ffff:/, "");
    const now = Date.now();
    const expiresAt =
      typeof durationMinutes === "number" && durationMinutes > 0 ? now + durationMinutes * 60_000 : null;
    const entry: BannedIp = {
      ip,
      reason: reason.trim().slice(0, 200) || "Abuse / spam",
      bannedAt: now,
      expiresAt,
    };
    this.bans.set(ip, entry);
    void this.save();
    return entry;
  }

  unban(rawIp: string): boolean {
    const ip = (rawIp || "").trim().replace(/^::ffff:/, "");
    const deleted = this.bans.delete(ip);
    if (deleted) void this.save();
    return deleted;
  }

  snapshot() {
    this.prune();
    return {
      maintenanceMode: this.maintenanceMode,
      bannedIps: [...this.bans.values()].sort((a, b) => b.bannedAt - a.bannedAt),
    };
  }
}

export const moderation = new ModerationStore();
