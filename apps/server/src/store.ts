import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ControlMode, VideoInfo, Visibility, VoiceMode } from "@watchalong/shared";

/** The durable part of a room: everything needed to bring a scheduled party back after a restart. */
export interface RoomRecord {
  id: string;
  name: string;
  visibility: Visibility;
  passwordHash: string | null;
  controls: ControlMode;
  voice: VoiceMode;
  ownerKey: string | null;
  createdAt: number;
  scheduledAt: number | null;
  scheduledVideo: VideoInfo | null;
  startedAt: number | null;
}

export interface RoomStore {
  readonly durable: boolean;
  save(r: RoomRecord): Promise<void>;
  delete(id: string): Promise<void>;
  loadAll(): Promise<RoomRecord[]>;
  /** Optional small append-only log (newest first), used for the admin's restart history. */
  pushLog?(key: string, value: string, keep: number): Promise<void>;
  listLog?(key: string, count: number): Promise<string[]>;
  getJson?<T>(key: string): Promise<T | null>;
  setJson?<T>(key: string, value: T): Promise<void>;
  ping?(): Promise<number | null>;
}

/** Default: instant rooms stay in memory; admin JSON snapshots save to a local file. */
export class MemoryStore implements RoomStore {
  readonly durable = false;
  private dataDir = join(process.cwd(), ".data");
  async save() {}
  async delete() {}
  async loadAll() {
    return [];
  }
  async getJson<T>(key: string): Promise<T | null> {
    try {
      const safe = key.replace(/[^a-zA-Z0-9_-]/g, "_");
      const raw = await readFile(join(this.dataDir, `${safe}.json`), "utf8");
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  async setJson<T>(key: string, value: T): Promise<void> {
    try {
      const safe = key.replace(/[^a-zA-Z0-9_-]/g, "_");
      const file = join(this.dataDir, `${safe}.json`);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify(value), "utf8");
    } catch {
      /* ignore read-only fs */
    }
  }
}

/**
 * Upstash Redis over its REST API (free tier, no extra dependency). Enabled when
 * UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set.
 */
export class UpstashStore implements RoomStore {
  readonly durable = true;
  private prefix = "couch:room:";
  constructor(
    private url: string,
    private token: string,
  ) {}

  private async cmd<T>(...args: (string | number)[]): Promise<T> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(5000),
    });
    const body = (await res.json()) as { result?: T; error?: string };
    if (!res.ok || body.error) throw new Error(body.error || `Upstash ${res.status}`);
    return body.result as T;
  }

  async save(r: RoomRecord) {
    // Expire a day after the party (or 31 days out for far-future ones) so nothing lingers forever.
    const until = (r.scheduledAt ?? Date.now()) + 24 * 3600_000;
    const ttl = Math.max(3600, Math.min(31 * 86400, Math.ceil((until - Date.now()) / 1000)));
    await this.cmd("SET", this.prefix + r.id, JSON.stringify(r), "EX", ttl);
  }

  async delete(id: string) {
    await this.cmd("DEL", this.prefix + id);
  }

  async pushLog(key: string, value: string, keep: number) {
    await this.cmd("LPUSH", key, value);
    await this.cmd("LTRIM", key, 0, keep - 1);
  }

  async listLog(key: string, count: number): Promise<string[]> {
    return this.cmd<string[]>("LRANGE", key, 0, count - 1);
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.cmd<string | null>("GET", key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async setJson<T>(key: string, value: T): Promise<void> {
    await this.cmd("SET", key, JSON.stringify(value));
  }

  async ping(): Promise<number | null> {
    const start = Date.now();
    try {
      await this.cmd("PING");
      return Date.now() - start;
    } catch {
      return null;
    }
  }

  async loadAll(): Promise<RoomRecord[]> {
    const keys = await this.cmd<string[]>("KEYS", `${this.prefix}*`);
    if (!keys.length) return [];
    const values = await this.cmd<(string | null)[]>("MGET", ...keys);
    return values.flatMap((v) => {
      try {
        return v ? [JSON.parse(v) as RoomRecord] : [];
      } catch {
        return [];
      }
    });
  }
}

export function createStore(): RoomStore {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return new UpstashStore(url.replace(/\/$/, ""), token);
  return new MemoryStore();
}
