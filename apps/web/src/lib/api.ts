import type { ChatMessage, Member, PlaybackState, QueueItem, RoomSummary, Visibility } from "@watchalong/shared";
import { SERVER_URL } from "./config";
import { getClientKey } from "./identity";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Can't reach the Syncd server. It may be waking up, so try again in a few seconds.", 0);
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(body.error || `Request failed (${res.status})`, res.status);
  return body;
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export interface CreateRoomInput {
  name: string;
  visibility: Visibility;
  password?: string;
  /** Epoch ms for a scheduled party. */
  scheduledAt?: number;
  /** Optional YouTube link that starts automatically at the scheduled time. */
  videoUrl?: string;
}

export interface AdminMember extends Member {
  ip?: string;
}

export interface AdminRoomSummary extends RoomSummary {
  /** Everyone in the room (older servers don't send it). */
  members?: AdminMember[];
  upcoming: boolean;
  startedAt: number | null;
}

export interface AdminTrafficLocation {
  key: string;
  city: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  isLocal?: boolean;
  activeCount: number;
  visitCount: number;
  lastSeen: number;
}

export interface AdminErrorLog {
  id: string;
  ts: number;
  level?: "warn" | "error";
  source: string;
  message: string;
  detail?: string;
}

export interface AdminStats {
  serverTime: number;
  uptime: number;
  durable: boolean;
  totals: {
    liveRooms: number;
    upcomingRooms: number;
    totalRooms: number;
    totalMembersOnline: number;
    activeConnections: number;
  };
  rooms: AdminRoomSummary[];
  traffic: {
    activeSockets: number;
    totalVisits: number;
    locations: AdminTrafficLocation[];
  };
  errors: AdminErrorLog[];
  /** Every server event, newest first (older servers don't send it). */
  events?: AdminEvent[];
  memory?: { rssMb: number; heapMb: number };
  insights?: AdminInsights;
  breakdown?: {
    platforms: { youtube: number; gdrive: number; twitch: number; kick: number };
    voice: { activeVoiceRooms: number; totalVoiceParticipants: number };
  };
  resources?: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    activeDriveStreams: number;
    redisLatencyMs: number | null;
  };
  moderation?: {
    maintenanceMode: boolean;
    bannedIps: { ip: string; reason: string; bannedAt: number; expiresAt: number | null }[];
  };
  analytics?: AdminAnalytics;
  reports?: AdminUserReport[];
}

export interface AdminUserReport {
  id: string;
  ts: number;
  roomId: string;
  roomName: string;
  reporterName: string;
  message: string;
  ip: string;
  resolved: boolean;
}

export interface AdminRoomHistoryEntry {
  id: string;
  name: string;
  visibility: Visibility;
  hasPassword: boolean;
  region: string;
  countryCode: string;
  createdAt: number;
  closedAt: number | null;
  peakMembers: number;
  members: { name: string; role: "host" | "mod" | "viewer"; joinedAt: number }[];
  played: { title: string; provider: string; videoId: string; playedAt: number }[];
}

export interface AdminAnalytics {
  totals: {
    allTimeRooms: number;
    allTimeJoins: number;
    allTimePlays: number;
    todayRooms: number;
    todayJoins: number;
    todayPlays: number;
  };
  regions: { region: string; countryCode: string; rooms: number; todayRooms: number }[];
  rooms: AdminRoomHistoryEntry[];
}

export interface AdminRoomDetail {
  room: RoomSummary;
  members: AdminMember[];
  queue: QueueItem[];
  messages: ChatMessage[];
  playback: PlaybackState;
}

export interface AdminDeviceRow {
  device: string;
  browser: string;
  online: number;
  sessions: number;
  drops: number;
  problems: number;
}

export interface AdminPeak {
  sockets: number;
  inRooms: number;
  at: number;
}

export interface AdminVideoRow {
  provider: string;
  videoId: string;
  title: string;
  author: string;
  plays: number;
  rooms: number;
  peakViewers: number;
  lastPlayed: number;
}

export interface AdminHealthSample {
  t: number;
  rssMb: number;
  heapMb: number;
  sockets: number;
  rooms: number;
  inRooms: number;
  lagMaxMs: number;
}

export interface AdminRestart {
  at: number;
  kind: "start" | "stop" | "crash";
  detail?: string;
}

export interface AdminInsights {
  devices: AdminDeviceRow[];
  peaks: { today: AdminPeak; sinceStart: AdminPeak };
  topVideos: AdminVideoRow[];
  health: AdminHealthSample[];
  restarts: AdminRestart[];
  restartsSaved: boolean;
}

export interface AdminEvent {
  ts: number;
  level: "info" | "warn" | "error";
  event: string;
  /** Plain-English sentence (older servers don't send it). */
  summary?: string;
  [field: string]: unknown;
}

export const api = {
  listRooms: () => request<{ rooms: RoomSummary[]; upcoming: RoomSummary[] }>("/api/rooms"),
  getRoom: (id: string) => request<{ room: RoomSummary }>(`/api/rooms/${encodeURIComponent(id)}`).then((r) => r.room),
  createRoom: (input: CreateRoomInput) =>
    request<{ id: string }>("/api/rooms", {
      method: "POST",
      // The creator's key lets the server give them host whenever they're in the room.
      body: JSON.stringify({ ...input, ownerKey: getClientKey() }),
    }).then((r) => r.id),
  getAdminStats: (password: string) =>
    request<AdminStats>("/api/admin/stats", {
      headers: { "X-Admin-Password": password },
    }),
  adminCloseRoom: (password: string, roomId: string, reason?: string) =>
    request<{ ok: boolean }>(`/api/admin/rooms/${encodeURIComponent(roomId)}/close`, {
      method: "POST",
      headers: { "X-Admin-Password": password },
      body: JSON.stringify({ reason }),
    }),
  adminKick: (password: string, roomId: string, memberId: string) =>
    request<{ ok: boolean }>(`/api/admin/rooms/${encodeURIComponent(roomId)}/kick`, {
      method: "POST",
      headers: { "X-Admin-Password": password },
      body: JSON.stringify({ memberId }),
    }),
  adminBroadcast: (password: string, text: string) =>
    request<{ ok: boolean; rooms: number }>("/api/admin/broadcast", {
      method: "POST",
      headers: { "X-Admin-Password": password },
      body: JSON.stringify({ text }),
    }),
  clearAdminErrors: (password: string) =>
    request<{ ok: boolean }>("/api/admin/errors/clear", {
      method: "POST",
      headers: { "X-Admin-Password": password },
    }),
  inspectAdminRoom: (password: string, roomId: string) =>
    request<AdminRoomDetail>(`/api/admin/rooms/${encodeURIComponent(roomId)}`, {
      headers: { "X-Admin-Password": password },
    }),
  clearAdminRoomQueue: (password: string, roomId: string) =>
    request<{ ok: boolean }>(`/api/admin/rooms/${encodeURIComponent(roomId)}/clear-queue`, {
      method: "POST",
      headers: { "X-Admin-Password": password },
    }),
  banIp: (password: string, ip: string, reason?: string, durationMinutes?: number | null) =>
    request<{ ok: boolean }>("/api/admin/moderation/ban", {
      method: "POST",
      headers: { "X-Admin-Password": password },
      body: JSON.stringify({ ip, reason, durationMinutes }),
    }),
  unbanIp: (password: string, ip: string) =>
    request<{ ok: boolean }>("/api/admin/moderation/unban", {
      method: "POST",
      headers: { "X-Admin-Password": password },
      body: JSON.stringify({ ip }),
    }),
  setMaintenanceMode: (password: string, enabled: boolean) =>
    request<{ ok: boolean; maintenanceMode: boolean }>("/api/admin/moderation/maintenance", {
      method: "POST",
      headers: { "X-Admin-Password": password },
      body: JSON.stringify({ enabled }),
    }),
  submitReport: (input: { roomId: string; roomName: string; reporterName: string; message: string }) =>
    request<{ ok: boolean; id: string }>("/api/reports", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  resolveAdminReport: (password: string, reportId: string, resolved = true) =>
    request<{ ok: boolean }>(`/api/admin/reports/${encodeURIComponent(reportId)}/resolve`, {
      method: "POST",
      headers: { "X-Admin-Password": password },
      body: JSON.stringify({ resolved }),
    }),
  clearAdminReports: (password: string) =>
    request<{ ok: boolean }>("/api/admin/reports/clear", {
      method: "POST",
      headers: { "X-Admin-Password": password },
    }),
};
