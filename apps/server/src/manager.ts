import { LIMITS, type ControlMode, type RoomSummary, type VideoInfo, type Visibility, type VoiceMode } from "@watchalong/shared";
import { Room, RoomError } from "./room.js";
import type { RoomStore } from "./store.js";
import { logError, logInfo } from "./log.js";
import { hashPassword, roomCode } from "./util.js";

export interface ManagerOptions {
  /** Hard cap on concurrent rooms, protecting a small free-tier instance. */
  maxRooms: number;
  /** How long a room may sit with nobody connected before it is deleted. */
  emptyTtlMs: number;
  store: RoomStore;
}

/** A started scheduled party stays around this long even if nobody is in it yet. */
const STARTED_GRACE_MS = 24 * 3600_000;

/**
 * In-memory room registry. Scheduled parties are also written to the store so they
 * survive restarts (the free host sleeps when idle). To run several instances later,
 * move all room state into Redis and add the Socket.IO Redis adapter with sticky sessions.
 */
export class RoomManager {
  private rooms = new Map<string, Room>();
  constructor(private opts: ManagerOptions) {}

  get size() {
    return this.rooms.size;
  }

  get durable() {
    return this.opts.store.durable;
  }

  get(id: string): Room | undefined {
    return this.rooms.get(id);
  }

  async create(input: {
    name: string;
    visibility: Visibility;
    password?: string;
    ownerKey?: string;
    scheduledAt?: number;
    scheduledVideo?: VideoInfo | null;
  }): Promise<Room> {
    if (this.rooms.size >= this.opts.maxRooms) throw new RoomError("The server is at capacity. Try again soon.");
    let id = roomCode();
    while (this.rooms.has(id)) id = roomCode();
    const room = new Room({
      id,
      name: input.name.slice(0, LIMITS.roomNameMax) || "Watch Party",
      visibility: input.visibility,
      passwordHash: input.password ? await hashPassword(input.password) : null,
      ownerKey: input.ownerKey ?? null,
      scheduledAt: input.scheduledAt ?? null,
      scheduledVideo: input.scheduledVideo ?? null,
    });
    this.rooms.set(id, room);
    await this.persist(room);
    return room;
  }

  /**
   * Bring back a room lost in a restart, under its old code, from what a returning
   * client remembered. Returns the existing room if someone else restored it first.
   */
  async restore(
    id: string,
    input: {
      name: string;
      visibility: Visibility;
      password?: string;
      ownerKey: string | null;
      ownerHash: string | null;
      controls: ControlMode;
      voice: VoiceMode;
      scheduledAt: number | null;
      scheduledVideo: VideoInfo | null;
      startedAt: number | null;
    },
  ): Promise<{ room: Room; restored: boolean }> {
    if (this.closedByAdmin.has(id)) throw new RoomError("This room was closed by the Syncd team.");
    const passwordHash = input.password ? await hashPassword(input.password) : null;
    const existing = this.rooms.get(id); // someone may have restored it while we hashed
    if (existing) return { room: existing, restored: false };
    if (this.rooms.size >= this.opts.maxRooms) throw new RoomError("The server is at capacity. Try again soon.");
    const room = new Room({
      id,
      name: input.name.slice(0, LIMITS.roomNameMax) || "Watch Party",
      visibility: input.visibility,
      passwordHash,
      ownerKey: input.ownerKey,
      ownerHash: input.ownerHash,
      controls: input.controls,
      voice: input.voice,
      scheduledAt: input.scheduledAt,
      scheduledVideo: input.scheduledVideo,
      startedAt: input.startedAt,
    });
    this.rooms.set(id, room);
    await this.persist(room);
    return { room, restored: true };
  }

  /** Save scheduled rooms; instant rooms live only in memory. */
  async persist(room: Room) {
    if (room.scheduledAt === null) return;
    try {
      await this.opts.store.save(room.record());
    } catch (e) {
      logError("store.save_failed", { room: room.id }, e);
    }
  }

  /** Bring scheduled parties back after a restart. */
  async hydrate() {
    try {
      const records = await this.opts.store.loadAll();
      for (const r of records) if (!this.rooms.has(r.id)) this.rooms.set(r.id, Room.fromRecord(r));
      logInfo("store.hydrated", { scheduledParties: records.length });
    } catch (e) {
      logError("store.load_failed", {}, e);
    }
  }

  /** Public rooms with people in them right now. */
  listPublic(limit = 50): RoomSummary[] {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public" && !r.passwordHash && !r.upcoming && r.onlineCount > 0)
      .map((r) => r.summary())
      .sort((a, b) => b.memberCount - a.memberCount || b.createdAt - a.createdAt)
      .slice(0, limit);
  }

  /** Public parties that haven't started yet, soonest first. */
  listUpcoming(limit = 20): RoomSummary[] {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public" && !r.passwordHash && r.upcoming)
      .map((r) => r.summary())
      .sort((a, b) => a.schedule!.at - b.schedule!.at)
      .slice(0, limit);
  }

  all(): IterableIterator<Room> {
    return this.rooms.values();
  }

  /** Rooms an admin closed: they must not come back through a restore. */
  private closedByAdmin = new Set<string>();

  /** Admin panel: delete a room now. */
  remove(id: string): Room | undefined {
    const r = this.rooms.get(id);
    if (!r) return undefined;
    this.rooms.delete(id);
    this.closedByAdmin.add(id);
    if (r.scheduledAt !== null) this.opts.store.delete(id).catch((e) => logError("store.delete_failed", { room: id }, e));
    return r;
  }

  /** People currently connected to any room. */
  peopleInRooms(): number {
    let n = 0;
    for (const r of this.rooms.values()) n += r.onlineCount;
    return n;
  }

  /** Delete rooms that have been empty longer than the TTL. Returns deleted ids. */
  sweep(now = Date.now()): string[] {
    const gone: string[] = [];
    for (const [id, r] of this.rooms) {
      if (r.upcoming) continue;
      if (r.startedAt !== null && now - r.startedAt < STARTED_GRACE_MS) continue;
      if (r.emptySince !== null && now - r.emptySince > this.opts.emptyTtlMs) {
        this.rooms.delete(id);
        gone.push(id);
        if (r.scheduledAt !== null) this.opts.store.delete(id).catch((e) => logError("store.delete_failed", { room: id }, e));
      }
    }
    return gone;
  }
}
