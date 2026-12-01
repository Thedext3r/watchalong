import { randomUUID } from "node:crypto";
import type { RoomStore } from "./store.js";

export interface UserReport {
  id: string;
  ts: number;
  roomId: string;
  roomName: string;
  reporterName: string;
  message: string;
  ip: string;
  resolved: boolean;
}

const STORAGE_KEY = "couch:admin:reports";
const MAX_REPORTS = 100;

class UserReportStore {
  private store: RoomStore | null = null;
  private entries: UserReport[] = [];

  async init(store: RoomStore) {
    this.store = store;
    if (!store.getJson) return;
    const saved = await store.getJson<UserReport[]>(STORAGE_KEY);
    if (Array.isArray(saved)) {
      this.entries = saved.slice(0, MAX_REPORTS);
    }
  }

  private async save() {
    if (!this.store?.setJson) return;
    try {
      await this.store.setJson(STORAGE_KEY, this.entries);
    } catch {
      /* ignore */
    }
  }

  add(input: { roomId: string; roomName: string; reporterName: string; message: string; ip: string }): UserReport {
    const entry: UserReport = {
      id: randomUUID().slice(0, 8),
      ts: Date.now(),
      roomId: input.roomId.slice(0, 24),
      roomName: input.roomName.slice(0, 64),
      reporterName: input.reporterName.slice(0, 32),
      message: input.message.slice(0, 500),
      ip: input.ip.slice(0, 64),
      resolved: false,
    };
    this.entries.unshift(entry);
    if (this.entries.length > MAX_REPORTS) this.entries.length = MAX_REPORTS;
    void this.save();
    return entry;
  }

  resolve(id: string, resolved = true): boolean {
    const found = this.entries.find((r) => r.id === id);
    if (!found) return false;
    found.resolved = resolved;
    void this.save();
    return true;
  }

  clear() {
    this.entries = [];
    void this.save();
  }

  list(): UserReport[] {
    return this.entries;
  }
}

export const userReports = new UserReportStore();
