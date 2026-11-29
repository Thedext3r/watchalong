import { LIMITS, type RoomSummary, type Visibility } from "@watchalong/shared";
import { Room, RoomError } from "./room.js";
import { hashPassword, roomCode } from "./util.js";

export interface ManagerOptions {
  /** Hard cap on concurrent rooms, protecting a small free-tier instance. */
  maxRooms: number;
  /** How long a room may sit with nobody connected before it is deleted. */
  emptyTtlMs: number;
}

/**
 * In-memory room registry. A single instance is plenty for free-tier hosting.
 * To run several instances later, replace this with a Redis-backed store and add
 * the Socket.IO Redis adapter with sticky sessions.
 */
export class RoomManager {
  private rooms = new Map<string, Room>();
  constructor(private opts: ManagerOptions) {}

  get size() {
    return this.rooms.size;
  }

  get(id: string): Room | undefined {
    return this.rooms.get(id);
  }

  async create(input: { name: string; visibility: Visibility; password?: string }): Promise<Room> {
    if (this.rooms.size >= this.opts.maxRooms) throw new RoomError("The server is at capacity. Try again soon.");
    let id = roomCode();
    while (this.rooms.has(id)) id = roomCode();
    const room = new Room({
      id,
      name: input.name.slice(0, LIMITS.roomNameMax) || "Watch party",
      visibility: input.visibility,
      passwordHash: input.password ? await hashPassword(input.password) : null,
    });
    this.rooms.set(id, room);
    return room;
  }

  listPublic(limit = 50): RoomSummary[] {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public" && !r.passwordHash && r.onlineCount > 0)
      .map((r) => r.summary())
      .sort((a, b) => b.memberCount - a.memberCount || b.createdAt - a.createdAt)
      .slice(0, limit);
  }

  all(): IterableIterator<Room> {
    return this.rooms.values();
  }

  /** Delete rooms that have been empty longer than the TTL. Returns deleted ids. */
  sweep(now = Date.now()): string[] {
    const gone: string[] = [];
    for (const [id, r] of this.rooms) {
      if (r.emptySince !== null && now - r.emptySince > this.opts.emptyTtlMs) {
        this.rooms.delete(id);
        gone.push(id);
      }
    }
    return gone;
  }
}
