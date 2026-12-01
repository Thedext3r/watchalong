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

/**
 * Cloudflare D1 over its REST API (free tier: 100k writes/day, 5M reads/day).
 * Enabled when CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, and
 * CLOUDFLARE_API_TOKEN are set.
 */
export class CloudflareD1Store implements RoomStore {
  readonly durable = true;
  private endpoint: string;
  private schemaReady: Promise<void> | null = null;

  constructor(
    accountId: string,
    databaseId: string,
    private token: string,
  ) {
    this.endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;
  }

  private async rawQuery<T = Record<string, unknown>>(sql: string, params: (string | number | null)[] = []): Promise<T[]> {
    const res = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
      signal: AbortSignal.timeout(5000),
    });
    const body = (await res.json()) as {
      success?: boolean;
      errors?: { message?: string }[];
      result?: { results?: T[]; success?: boolean }[];
    };
    if (!res.ok || !body.success) {
      const msg = body.errors?.map((e) => e.message).filter(Boolean).join("; ") || `Cloudflare D1 ${res.status}`;
      throw new Error(msg);
    }
    return body.result?.[0]?.results ?? [];
  }

  private ensureSchema(): Promise<void> {
    if (!this.schemaReady) {
      this.schemaReady = this.rawQuery(
        `CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, data TEXT NOT NULL, expires_at INTEGER NOT NULL);
         CREATE TABLE IF NOT EXISTS kv_json (key TEXT PRIMARY KEY, value TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY AUTOINCREMENT, log_key TEXT NOT NULL, value TEXT NOT NULL);
         CREATE INDEX IF NOT EXISTS idx_logs_key_id ON logs(log_key, id DESC);`,
      )
        .then(() => undefined)
        .catch((e) => {
          this.schemaReady = null;
          throw e;
        });
    }
    return this.schemaReady;
  }

  private async query<T = Record<string, unknown>>(sql: string, params: (string | number | null)[] = []): Promise<T[]> {
    await this.ensureSchema();
    return this.rawQuery<T>(sql, params);
  }

  async save(r: RoomRecord) {
    const until = (r.scheduledAt ?? Date.now()) + 24 * 3600_000;
    await this.query(
      "INSERT INTO rooms (id, data, expires_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at",
      [r.id, JSON.stringify(r), until],
    );
  }

  async delete(id: string) {
    await this.query("DELETE FROM rooms WHERE id = ?", [id]);
  }

  async loadAll(): Promise<RoomRecord[]> {
    const now = Date.now();
    await this.query("DELETE FROM rooms WHERE expires_at < ?", [now]);
    const rows = await this.query<{ data: string }>("SELECT data FROM rooms WHERE expires_at >= ?", [now]);
    return rows.flatMap((row) => {
      try {
        return [JSON.parse(row.data) as RoomRecord];
      } catch {
        return [];
      }
    });
  }

  async pushLog(key: string, value: string, keep: number) {
    await this.query("INSERT INTO logs (log_key, value) VALUES (?, ?)", [key, value]);
    await this.query(
      "DELETE FROM logs WHERE log_key = ? AND id NOT IN (SELECT id FROM logs WHERE log_key = ? ORDER BY id DESC LIMIT ?)",
      [key, key, keep],
    );
  }

  async listLog(key: string, count: number): Promise<string[]> {
    const rows = await this.query<{ value: string }>(
      "SELECT value FROM logs WHERE log_key = ? ORDER BY id DESC LIMIT ?",
      [key, count],
    );
    return rows.map((r) => r.value);
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      const rows = await this.query<{ value: string }>("SELECT value FROM kv_json WHERE key = ?", [key]);
      return rows[0]?.value ? (JSON.parse(rows[0].value) as T) : null;
    } catch {
      return null;
    }
  }

  async setJson<T>(key: string, value: T): Promise<void> {
    await this.query(
      "INSERT INTO kv_json (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [key, JSON.stringify(value)],
    );
  }

  async ping(): Promise<number | null> {
    const start = Date.now();
    try {
      await this.rawQuery("SELECT 1");
      return Date.now() - start;
    } catch {
      return null;
    }
  }
}

export function createStore(): RoomStore {
  const cfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const cfD1Id = process.env.CLOUDFLARE_D1_DATABASE_ID;
  const cfToken = process.env.CLOUDFLARE_API_TOKEN;
  if (cfAccountId && cfD1Id && cfToken) return new CloudflareD1Store(cfAccountId, cfD1Id, cfToken);

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return new UpstashStore(url.replace(/\/$/, ""), token);
  return new MemoryStore();
}
