/**
 * Numbers for the admin panel that the server collects as it runs: what devices
 * people use (and which ones have trouble), peak viewers, the most-watched videos,
 * a health history, and restarts. Everything is in memory (it resets on restart),
 * except restart history, which is saved to Upstash when it's set up.
 */
import type { VideoInfo } from "@watchalong/shared";
import type { RoomStore } from "./store.js";

// ---------- devices ----------

export function classifyUA(ua: string | undefined): { device: string; browser: string } {
  const s = ua ?? "";
  const device = /iPhone|iPod/.test(s)
    ? "iPhone"
    : /iPad/.test(s) || (/Macintosh/.test(s) && /Mobile/.test(s))
      ? "iPad"
      : /Android/.test(s)
        ? /Mobile/.test(s)
          ? "Android phone"
          : "Android tablet"
        : /Windows/.test(s)
          ? "Windows"
          : /Macintosh|Mac OS X/.test(s)
            ? "Mac"
            : /CrOS/.test(s)
              ? "Chromebook"
              : /Linux/.test(s)
                ? "Linux"
                : "Other";
  const browser = /CriOS/.test(s)
    ? "Chrome"
    : /FxiOS|Firefox/.test(s)
      ? "Firefox"
      : /EdgiOS|Edg\//.test(s)
        ? "Edge"
        : /SamsungBrowser/.test(s)
          ? "Samsung Internet"
          : /OPR\/|Opera/.test(s)
            ? "Opera"
            : /Instagram|FBAN|FBAV|Twitter|Discord|Snapchat|Line\//.test(s)
              ? "In-app browser"
              : /Chrome\//.test(s)
                ? "Chrome"
                : /Safari\//.test(s)
                  ? "Safari"
                  : "Other";
  return { device, browser };
}

interface DeviceRow {
  device: string;
  browser: string;
  online: number;
  sessions: number;
  /** Dropped while in a room without leaving (ping timeout or connection error). */
  drops: number;
  /** Problems reported by the browser (crashes, failed rejoins, player errors). */
  problems: number;
}

const devices = new Map<string, DeviceRow>();
const sockets = new Map<string, string>(); // socket id -> device row key

function row(ua: string | undefined): DeviceRow {
  const { device, browser } = classifyUA(ua);
  const k = `${device}|${browser}`;
  let r = devices.get(k);
  if (!r) devices.set(k, (r = { device, browser, online: 0, sessions: 0, drops: 0, problems: 0 }));
  return r;
}

export function deviceConnected(sid: string, ua: string | undefined) {
  const r = row(ua);
  r.online++;
  r.sessions++;
  sockets.set(sid, `${r.device}|${r.browser}`);
}

export function deviceDisconnected(sid: string, droppedInRoom: boolean) {
  const k = sockets.get(sid);
  sockets.delete(sid);
  const r = k ? devices.get(k) : undefined;
  if (!r) return;
  r.online = Math.max(0, r.online - 1);
  if (droppedInRoom) r.drops++;
}

export function deviceProblem(ua: string | undefined) {
  row(ua).problems++;
}

// ---------- peaks ----------

const peaks = {
  day: new Date().toISOString().slice(0, 10),
  today: { sockets: 0, inRooms: 0, at: 0 },
  sinceStart: { sockets: 0, inRooms: 0, at: 0 },
};

export function recordLoad(socketCount: number, inRooms: number) {
  const day = new Date().toISOString().slice(0, 10);
  if (day !== peaks.day) {
    peaks.day = day;
    peaks.today = { sockets: 0, inRooms: 0, at: 0 };
  }
  for (const p of [peaks.today, peaks.sinceStart]) {
    if (inRooms > p.inRooms || (inRooms === p.inRooms && socketCount > p.sockets)) {
      p.inRooms = inRooms;
      p.sockets = Math.max(p.sockets, socketCount);
      p.at = Date.now();
    } else if (socketCount > p.sockets) p.sockets = socketCount;
  }
}

// ---------- videos ----------

interface VideoRow {
  provider: string;
  videoId: string;
  title: string;
  author: string;
  plays: number;
  rooms: Set<string>;
  peakViewers: number;
  lastPlayed: number;
}
const videos = new Map<string, VideoRow>();

export function recordPlay(v: VideoInfo, roomId: string, viewers: number) {
  const k = `${v.provider ?? "youtube"}:${v.videoId}`;
  let r = videos.get(k);
  if (!r) {
    if (videos.size >= 500) {
      // Keep memory bounded: drop the least played.
      const least = [...videos.entries()].sort((a, b) => a[1].plays - b[1].plays || a[1].lastPlayed - b[1].lastPlayed)[0];
      if (least) videos.delete(least[0]);
    }
    videos.set(k, (r = { provider: v.provider ?? "youtube", videoId: v.videoId, title: v.title, author: v.author, plays: 0, rooms: new Set(), peakViewers: 0, lastPlayed: 0 }));
  }
  r.plays++;
  r.rooms.add(roomId);
  r.peakViewers = Math.max(r.peakViewers, viewers);
  r.lastPlayed = Date.now();
}

// ---------- health history ----------

export interface HealthSample {
  t: number;
  rssMb: number;
  heapMb: number;
  sockets: number;
  rooms: number;
  inRooms: number;
  lagMaxMs: number;
}
const HEALTH_MAX = 360; // 6 hours at one a minute
const health: HealthSample[] = [];

export function recordHealth(s: HealthSample) {
  health.push(s);
  if (health.length > HEALTH_MAX) health.shift();
}

// ---------- restarts ----------

export interface RestartEvent {
  at: number;
  kind: "start" | "stop" | "crash";
  detail?: string;
}
const RESTART_KEY = "syncd:restarts";
let restarts: RestartEvent[] = [];
let restartStore: RoomStore | null = null;

export async function loadRestarts(store: RoomStore) {
  restartStore = store;
  if (store.listLog) {
    try {
      restarts = (await store.listLog(RESTART_KEY, 30)).flatMap((s) => {
        try {
          return [JSON.parse(s) as RestartEvent];
        } catch {
          return [];
        }
      });
    } catch {
      /* history is a nice-to-have */
    }
  }
}

export function recordRestart(e: RestartEvent): Promise<void> {
  restarts.unshift(e);
  if (restarts.length > 30) restarts.length = 30;
  return restartStore?.pushLog ? restartStore.pushLog(RESTART_KEY, JSON.stringify(e), 30).catch(() => {}) : Promise.resolve();
}

// ---------- for the admin panel ----------

export function insightsSnapshot() {
  return {
    devices: [...devices.values()].sort((a, b) => b.sessions - a.sessions),
    peaks: { today: peaks.today, sinceStart: peaks.sinceStart },
    topVideos: [...videos.values()]
      .sort((a, b) => b.plays - a.plays || b.peakViewers - a.peakViewers)
      .slice(0, 15)
      .map(({ rooms, ...v }) => ({ ...v, rooms: rooms.size })),
    health,
    restarts,
    restartsSaved: !!restartStore?.durable,
  };
}
