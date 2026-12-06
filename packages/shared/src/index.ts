// Shared protocol between the Watchalong web app and the realtime server.
// Everything here must stay runtime-agnostic (browser + Node).

export const LIMITS = {
  nameMin: 2,
  nameMax: 24,
  roomNameMax: 48,
  passwordMax: 64,
  chatMax: 500,
  chatHistory: 150,
  queueMax: 100,
  membersMax: 50,
  /** WebRTC mesh: every voice participant connects to every other one. */
  voiceMax: 12,
  replyPreview: 140,
} as const;

/** Unambiguous lowercase alphabet for short, shareable room codes. */
export const ROOM_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_RE = /^[a-z0-9]{4,16}$/;

export const REACTIONS = ["❤️", "😂", "😮", "🔥", "👏", "😢", "🎉", "💀"] as const;
/** Apple Messages-style Tapbacks on chat messages. One per person per message. */
export const TAPBACKS = ["❤️", "👍", "👎", "😂", "‼️", "❓"] as const;
export type ReactionEmoji = (typeof REACTIONS)[number];

export type Role = "host" | "mod" | "viewer";
export type Visibility = "public" | "private";
/** Who may control playback and the queue. */
export type ControlMode = "everyone" | "staff";
/** Who may talk in voice chat. Everyone else can still listen. */
export type VoiceMode = "everyone" | "speakers";

export interface Member {
  /** Public, non-secret member id. */
  id: string;
  name: string;
  color: string;
  role: Role;
  joinedAt: number;
  online: boolean;
  /** Extra roles the host can grant on top of `role`. */
  chatMod: boolean;
  speaker: boolean;
  /** Muted in text chat by a moderator. */
  chatMuted: boolean;
  /** Voice state. */
  inVoice: boolean;
  micMuted: boolean;
  handRaised: boolean;
}

/** Where a video comes from. Missing means YouTube (rooms saved before Twitch/Kick/Drive). */
export type Provider = "youtube" | "twitch" | "kick" | "gdrive";

export interface VideoInfo {
  provider?: Provider;
  /** YouTube: the 11-char video id. Twitch: the channel login. Kick: the channel slug. */
  videoId: string;
  title: string;
  author: string;
  /** May be empty (Kick); the UI shows a branded card instead. */
  thumbnail: string;
  /** Known to be a live channel when added (Twitch and Kick channels). */
  live?: boolean;
}

export const PROVIDER_NAME: Record<Provider, string> = { youtube: "YouTube", twitch: "Twitch", kick: "Kick", gdrive: "Drive" };

export const providerOf = (v: Pick<VideoInfo, "provider">): Provider => v.provider ?? "youtube";

/** Same video, regardless of which object it lives in. */
export const sameVideo = (a: VideoInfo, b: VideoInfo) => providerOf(a) === providerOf(b) && a.videoId === b.videoId;

/** Copy just the VideoInfo fields (drops queue metadata). */
export function toVideoInfo(v: VideoInfo): VideoInfo {
  const out: VideoInfo = { videoId: v.videoId, title: v.title, author: v.author, thumbnail: v.thumbnail };
  if (v.provider && v.provider !== "youtube") out.provider = v.provider;
  if (v.live) out.live = true;
  return out;
}

export interface QueueItem extends VideoInfo {
  qid: string;
  addedBy: string;
  addedByName: string;
  addedAt: number;
  votes: string[];
}

export const PLAYBACK_RATES = [1, 1.5, 1.75, 2] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export interface PlaybackState {
  video: VideoInfo | null;
  playing: boolean;
  /** Position in seconds at `updatedAt`. */
  position: number;
  /** Server epoch ms when `position` was sampled. */
  updatedAt: number;
  /** Increments every time a new video is loaded. */
  loadId: number;
  /** Host-controlled playback speed (defaults to 1). */
  playbackRate?: PlaybackRate;
  /** Host-controlled captions state (defaults to false). */
  captions?: boolean;
  /**
   * True once any client has detected that this video is a live stream. Live streams
   * play at the live edge instead of a shared position.
   */
  live?: boolean;
}

export type ChatKind = "chat" | "me" | "gif" | "system";

export interface ReplyRef {
  id: string;
  memberId: string | null;
  name: string;
  /** Truncated copy of the original text, so the quote survives history trimming. */
  text: string;
}

export interface ChatMessage {
  id: string;
  kind: ChatKind;
  memberId: string | null;
  name: string;
  color: string;
  text: string;
  ts: number;
  replyTo?: ReplyRef;
  deleted?: boolean;
  /** Tapbacks: emoji -> member ids who chose it. */
  reactions?: Record<string, string[]>;
}

/** A watch party planned for a set time. Before `startedAt` the room is a lobby. */
export interface Schedule {
  at: number;
  /** Optional video that starts automatically at `at`. */
  video: VideoInfo | null;
  startedAt: number | null;
}

/** Scheduling window accepted by the server. */
export const SCHEDULE_MAX_DAYS = 30;

export interface RoomSettings {
  name: string;
  visibility: Visibility;
  hasPassword: boolean;
  controls: ControlMode;
  voice: VoiceMode;
  schedule: Schedule | null;
  /**
   * One-way hash of the creator's secret client key. Members remember it so that if
   * the room has to be restored after a server restart, the creator still gets host back.
   */
  owner?: string | null;
}

export interface RoomSnapshot {
  id: string;
  settings: RoomSettings;
  members: Member[];
  queue: QueueItem[];
  playback: PlaybackState;
  messages: ChatMessage[];
}

/** Public listing entry, served over HTTP. */
export interface RoomSummary {
  id: string;
  name: string;
  visibility: Visibility;
  hasPassword: boolean;
  memberCount: number;
  nowPlaying: VideoInfo | null;
  createdAt: number;
  schedule: Schedule | null;
}

export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

export interface JoinPayload {
  roomId: string;
  name: string;
  password?: string;
  /**
   * Sent only after a failed rejoin: what this browser last saw of the room, so the
   * room can come back under the same link when the server restarted (rooms live in memory).
   */
  restore?: RoomRestore;
  /** Rejoining after a disconnect as the room's host (used to hand host back after a restore). */
  wasHost?: boolean;
}

/** A video as remembered by a client; the server rebuilds and checks it. */
export interface RestoreVideo {
  provider?: Provider;
  videoId: string;
  title: string;
  author: string;
}

export interface RoomRestore {
  name: string;
  visibility: Visibility;
  hasPassword: boolean;
  controls: ControlMode;
  voice: VoiceMode;
  /** The sender was the host, so they become the room's owner again. */
  wasHost: boolean;
  /** The sender's role before the restart; they hold host only until the creator is back. */
  role: Role;
  /** The room's `settings.owner`, so the creator reclaims host whoever restores first. */
  owner: string | null;
  scheduledAt: number | null;
  startedAt: number | null;
  scheduledVideo: RestoreVideo | null;
  video: RestoreVideo | null;
  live: boolean;
  playing: boolean;
  /** Seconds, as of when the request is sent. */
  position: number;
  queue: RestoreVideo[];
}

/** The join error when a room is gone (closed, or lost in a server restart). */
export const ROOM_GONE = "This room doesn't exist or has closed.";

export interface SettingsPayload {
  name?: string;
  visibility?: Visibility;
  controls?: ControlMode;
  voice?: VoiceMode;
  /** `null` removes the password. */
  password?: string | null;
}

export interface ClientToServerEvents {
  "time:sync": (ack: (serverNow: number) => void) => void;
  "room:join": (p: JoinPayload, ack: Ack<{ selfId: string; snapshot: RoomSnapshot }>) => void;
  "room:leave": () => void;
  /** Host only: start a scheduled party now instead of waiting. */
  "room:start": (ack: Ack) => void;
  "room:settings": (p: SettingsPayload, ack: Ack) => void;
  "chat:send": (p: { text: string; kind?: "chat" | "me" | "gif"; replyTo?: string }, ack: Ack) => void;
  "chat:delete": (p: { messageId: string }) => void;
  /** Toggle a Tapback; picking a different one replaces yours. */
  "chat:tapback": (p: { messageId: string; emoji: string }) => void;
  "chat:typing": (typing: boolean) => void;
  "reaction:send": (emoji: string) => void;
  "player:load": (p: { url: string }, ack: Ack) => void;
  "player:play": (p: { position: number }) => void;
  "player:pause": (p: { position: number }) => void;
  "player:seek": (p: { position: number }) => void;
  "player:rate": (p: { rate: PlaybackRate }) => void;
  "player:captions": (p: { enabled: boolean }) => void;
  "player:ended": (p: { loadId: number }) => void;
  "player:live": (p: { loadId: number }) => void;
  "queue:add": (p: { url: string }, ack: Ack) => void;
  "queue:remove": (p: { qid: string }) => void;
  "queue:vote": (p: { qid: string }) => void;
  "queue:playNow": (p: { qid: string }) => void;
  "queue:skip": () => void;
  "queue:clear": () => void;
  "member:kick": (p: { memberId: string }) => void;
  "member:role": (p: { memberId: string; role: "mod" | "viewer" }) => void;
  "member:transferHost": (p: { memberId: string }) => void;
  "member:grant": (p: { memberId: string; chatMod?: boolean; speaker?: boolean }) => void;
  "member:chatMute": (p: { memberId: string; muted: boolean }) => void;
  "voice:join": (ack: Ack<{ peers: string[] }>) => void;
  "voice:leave": () => void;
  "voice:signal": (p: { to: string; data: VoiceSignal }) => void;
  "voice:mute": (muted: boolean) => void;
  "voice:hand": (raised: boolean) => void;
}

/** WebRTC signaling payloads relayed by the server between two voice participants. */
export type VoiceSignal =
  | { type: "offer" | "answer"; sdp: string }
  | { type: "candidate"; candidate: RTCIceCandidateInitLike };

/** Structural copy of RTCIceCandidateInit so this file stays DOM-free. */
export interface RTCIceCandidateInitLike {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export interface ServerToClientEvents {
  "room:settings": (s: RoomSettings) => void;
  "room:members": (m: Member[]) => void;
  "room:queue": (q: QueueItem[]) => void;
  "room:playback": (p: PlaybackState) => void;
  "room:kicked": () => void;
  "room:closed": (reason: string) => void;
  "chat:message": (m: ChatMessage) => void;
  "chat:typing": (memberIds: string[]) => void;
  "chat:deleted": (messageId: string) => void;
  "chat:tapbacks": (p: { messageId: string; reactions: Record<string, string[]> }) => void;
  "voice:signal": (p: { from: string; data: VoiceSignal }) => void;
  reaction: (r: { emoji: string; memberId: string; id: string }) => void;
  "server:notice": (n: { level: "info" | "error"; text: string }) => void;
}

/** Extract an 11-char YouTube video id from a URL or raw id. */
export function parseYouTubeId(input: string): string | null {
  const s = (input || "").trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const host = u.hostname.replace(/^(www\.|m\.|music\.)/, "");
    if (host === "youtu.be") {
      const id = u.pathname.slice(1, 12);
      return /^[\w-]{11}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const v = u.searchParams.get("v");
      if (v && /^[\w-]{11}/.test(v)) return v.slice(0, 11);
      const m = u.pathname.match(/^\/(?:live|embed|shorts|v)\/([\w-]{11})/);
      if (m) return m[1];
    }
  } catch {
    /* not a URL */
  }
  return null;
}

export interface MediaRef {
  provider: Provider;
  /** Same format as VideoInfo.videoId. */
  id: string;
}

const TWITCH_RESERVED = new Set([
  "directory", "videos", "settings", "search", "p", "downloads", "jobs", "turbo", "subscriptions",
  "inventory", "wallet", "drops", "friends", "messages", "login", "signup", "store", "prime", "following",
]);
const KICK_RESERVED = new Set([
  "browse", "categories", "category", "video", "videos", "clips", "following", "search", "dashboard",
  "settings", "login", "signup", "terms-of-service", "privacy-policy", "community-guidelines", "dmca-policy",
]);

/** Extract a Google Drive file id from a share, view, or download URL. */
export function parseDriveId(input: string): string | null {
  const s = (input || "").trim();
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host !== "drive.google.com" && host !== "docs.google.com") return null;
  const fileMatch = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{15,64})/);
  if (fileMatch) return fileMatch[1];
  const qId = u.searchParams.get("id");
  if (qId && /^[a-zA-Z0-9_-]{15,64}$/.test(qId)) return qId;
  return null;
}

/**
 * Parse a YouTube, Twitch, Kick, or Google Drive link. Twitch and Kick are live
 * channels only: a watch party on those platforms is about watching the stream as it happens.
 */
export function parseMediaUrl(input: string): MediaRef | null {
  const yt = parseYouTubeId(input);
  if (yt) return { provider: "youtube", id: yt };
  const gd = parseDriveId(input);
  if (gd) return { provider: "gdrive", id: gd };
  const s = (input || "").trim();
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  const parts = u.pathname.split("/").filter(Boolean);
  if (host === "twitch.tv") {
    const ch = parts[0]?.toLowerCase();
    if (parts.length === 1 && ch && /^[a-z0-9_]{3,25}$/.test(ch) && !TWITCH_RESERVED.has(ch)) return { provider: "twitch", id: ch };
    return null;
  }
  if (host === "kick.com" || host === "player.kick.com") {
    const slug = parts[0]?.toLowerCase();
    if (parts.length === 1 && slug && /^[a-z0-9_-]{3,25}$/.test(slug) && !KICK_RESERVED.has(slug)) return { provider: "kick", id: slug };
    return null;
  }
  return null;
}

/** Expected playback position (seconds) at a given server time. */
export function expectedPosition(p: PlaybackState, serverNow: number): number {
  if (!p.playing) return p.position;
  return p.position + (Math.max(0, serverNow - p.updatedAt) / 1000) * (p.playbackRate ?? 1);
}

export function canControl(role: Role, mode: ControlMode): boolean {
  return mode === "everyone" || role === "host" || role === "mod";
}

export function isStaff(role: Role): boolean {
  return role === "host" || role === "mod";
}

/** Host, moderators and chat moderators can delete messages and mute people in chat. */
export function canModerateChat(m: Pick<Member, "role" | "chatMod">): boolean {
  return isStaff(m.role) || m.chatMod;
}

/** Whether this member's microphone is allowed to be heard. */
export function canSpeak(m: Pick<Member, "role" | "speaker">, mode: VoiceMode): boolean {
  return mode === "everyone" || isStaff(m.role) || m.speaker;
}
