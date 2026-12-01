import { providerOf, type Role, type VideoInfo, type Visibility } from "@watchalong/shared";
import type { RoomStore } from "./store.js";

export interface RoomHistoryMember {
  name: string;
  role: Role;
  joinedAt: number;
}

export interface RoomHistoryVideo {
  title: string;
  provider: string;
  videoId: string;
  playedAt: number;
}

export interface RoomHistoryEntry {
  id: string;
  name: string;
  visibility: Visibility;
  hasPassword: boolean;
  region: string;
  countryCode: string;
  createdAt: number;
  closedAt: number | null;
  peakMembers: number;
  members: RoomHistoryMember[];
  played: RoomHistoryVideo[];
}

interface DayBucket {
  rooms: number;
  joins: number;
  plays: number;
}

interface RegionBucket {
  region: string;
  countryCode: string;
  rooms: number;
  todayKey: string;
  todayRooms: number;
}

interface PersistedAnalytics {
  allTimeRooms: number;
  allTimeJoins: number;
  allTimePlays: number;
  days: Record<string, DayBucket>;
  regions: Record<string, RegionBucket>;
  rooms: RoomHistoryEntry[];
}

export interface AnalyticsSnapshot {
  totals: {
    allTimeRooms: number;
    allTimeJoins: number;
    allTimePlays: number;
    todayRooms: number;
    todayJoins: number;
    todayPlays: number;
  };
  regions: { region: string; countryCode: string; rooms: number; todayRooms: number }[];
  rooms: RoomHistoryEntry[];
}

const STORAGE_KEY = "couch:admin:analytics";
const MAX_ROOMS = 200;
const MAX_MEMBERS_PER_ROOM = 100;
const MAX_VIDEOS_PER_ROOM = 100;
const MAX_DAYS = 30;

function dayKey(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

export class RoomHistoryStore {
  private store: RoomStore | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private data: PersistedAnalytics = {
    allTimeRooms: 0,
    allTimeJoins: 0,
    allTimePlays: 0,
    days: {},
    regions: {},
    rooms: [],
  };

  async init(store: RoomStore) {
    this.store = store;
    if (!store.getJson) return;
    const saved = await store.getJson<PersistedAnalytics>(STORAGE_KEY);
    if (saved && typeof saved === "object") {
      this.data = {
        allTimeRooms: saved.allTimeRooms || 0,
        allTimeJoins: saved.allTimeJoins || 0,
        allTimePlays: saved.allTimePlays || 0,
        days: saved.days || {},
        regions: saved.regions || {},
        rooms: Array.isArray(saved.rooms) ? saved.rooms : [],
      };
    }
  }

  private scheduleSave() {
    if (!this.store?.setJson || this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flush();
    }, 1500);
    this.saveTimer.unref?.();
  }

  async flush() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.store?.setJson) return;
    try {
      await this.store.setJson(STORAGE_KEY, this.data);
    } catch {
      /* ignore */
    }
  }

  private bumpDay(field: keyof DayBucket, ts = Date.now()) {
    const key = dayKey(ts);
    const bucket = (this.data.days[key] ??= { rooms: 0, joins: 0, plays: 0 });
    bucket[field] += 1;
    const keys = Object.keys(this.data.days).sort();
    while (keys.length > MAX_DAYS) {
      const oldest = keys.shift();
      if (oldest) delete this.data.days[oldest];
    }
  }

  private findRoom(id: string): RoomHistoryEntry | undefined {
    return this.data.rooms.find((r) => r.id === id);
  }

  recordRoomCreated(input: {
    id: string;
    name: string;
    visibility: Visibility;
    hasPassword: boolean;
    region: string;
    countryCode: string;
    createdAt: number;
  }) {
    if (this.findRoom(input.id)) return;
    this.data.allTimeRooms += 1;
    this.bumpDay("rooms", input.createdAt);

    const today = dayKey(input.createdAt);
    const regKey = `${input.countryCode}|${input.region}`;
    const reg = this.data.regions[regKey];
    if (reg) {
      reg.rooms += 1;
      if (reg.todayKey === today) reg.todayRooms += 1;
      else {
        reg.todayKey = today;
        reg.todayRooms = 1;
      }
    } else {
      this.data.regions[regKey] = {
        region: input.region,
        countryCode: input.countryCode,
        rooms: 1,
        todayKey: today,
        todayRooms: 1,
      };
    }

    this.data.rooms.unshift({
      id: input.id,
      name: input.name,
      visibility: input.visibility,
      hasPassword: input.hasPassword,
      region: input.region,
      countryCode: input.countryCode,
      createdAt: input.createdAt,
      closedAt: null,
      peakMembers: 0,
      members: [],
      played: [],
    });
    if (this.data.rooms.length > MAX_ROOMS) {
      this.data.rooms.length = MAX_ROOMS;
    }
    this.scheduleSave();
  }

  recordMemberJoined(roomId: string, name: string, role: Role, onlineCount: number, roomMeta?: { name: string; visibility: Visibility; hasPassword: boolean; createdAt: number }) {
    let entry = this.findRoom(roomId);
    if (!entry && roomMeta) {
      this.recordRoomCreated({
        id: roomId,
        name: roomMeta.name,
        visibility: roomMeta.visibility,
        hasPassword: roomMeta.hasPassword,
        region: "Unknown",
        countryCode: "??",
        createdAt: roomMeta.createdAt,
      });
      entry = this.findRoom(roomId);
    }
    if (!entry) return;

    this.data.allTimeJoins += 1;
    this.bumpDay("joins");
    if (onlineCount > entry.peakMembers) entry.peakMembers = onlineCount;
    if (entry.closedAt !== null) entry.closedAt = null;

    const existing = entry.members.find((m) => m.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      existing.role = role;
    } else if (entry.members.length < MAX_MEMBERS_PER_ROOM) {
      entry.members.push({ name, role, joinedAt: Date.now() });
    }
    this.scheduleSave();
  }

  recordVideoPlayed(roomId: string, video: VideoInfo) {
    const entry = this.findRoom(roomId);
    this.data.allTimePlays += 1;
    this.bumpDay("plays");
    if (!entry) {
      this.scheduleSave();
      return;
    }
    if (entry.played.length < MAX_VIDEOS_PER_ROOM) {
      entry.played.push({
        title: video.title,
        provider: providerOf(video),
        videoId: video.videoId,
        playedAt: Date.now(),
      });
    }
    this.scheduleSave();
  }

  recordRoomClosed(roomId: string, closedAt = Date.now()) {
    const entry = this.findRoom(roomId);
    if (!entry || entry.closedAt !== null) return;
    entry.closedAt = closedAt;
    this.scheduleSave();
  }

  updateRoomRegion(roomId: string, region: string, countryCode: string) {
    const entry = this.findRoom(roomId);
    if (!entry || (entry.region !== "Resolving…" && entry.region !== "Unknown")) return;
    const prevKey = `${entry.countryCode}|${entry.region}`;
    const prev = this.data.regions[prevKey];
    if (prev) {
      prev.rooms = Math.max(0, prev.rooms - 1);
      prev.todayRooms = Math.max(0, prev.todayRooms - 1);
      if (prev.rooms === 0) delete this.data.regions[prevKey];
    }
    entry.region = region;
    entry.countryCode = countryCode;
    const today = dayKey(entry.createdAt);
    const nextKey = `${countryCode}|${region}`;
    const reg = this.data.regions[nextKey];
    if (reg) {
      reg.rooms += 1;
      if (reg.todayKey === today) reg.todayRooms += 1;
      else {
        reg.todayKey = today;
        reg.todayRooms = 1;
      }
    } else {
      this.data.regions[nextKey] = {
        region,
        countryCode,
        rooms: 1,
        todayKey: today,
        todayRooms: today === dayKey() ? 1 : 0,
      };
    }
    this.scheduleSave();
  }

  snapshot(): AnalyticsSnapshot {
    const today = dayKey();
    const todayBucket = this.data.days[today] ?? { rooms: 0, joins: 0, plays: 0 };
    const regions = Object.values(this.data.regions)
      .map((r) => ({
        region: r.region,
        countryCode: r.countryCode,
        rooms: r.rooms,
        todayRooms: r.todayKey === today ? r.todayRooms : 0,
      }))
      .sort((a, b) => b.rooms - a.rooms || b.todayRooms - a.todayRooms);

    return {
      totals: {
        allTimeRooms: this.data.allTimeRooms,
        allTimeJoins: this.data.allTimeJoins,
        allTimePlays: this.data.allTimePlays,
        todayRooms: todayBucket.rooms,
        todayJoins: todayBucket.joins,
        todayPlays: todayBucket.plays,
      },
      regions,
      rooms: this.data.rooms,
    };
  }
}

export const roomHistory = new RoomHistoryStore();
