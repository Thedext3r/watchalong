import {
  LIMITS,
  canControl,
  canModerateChat,
  canSpeak,
  expectedPosition,
  isStaff,
  sameVideo,
  toVideoInfo,
  type ChatKind,
  type ChatMessage,
  type ControlMode,
  type Member,
  type PlaybackRate,
  type PlaybackState,
  type QueueItem,
  type Role,
  type RoomSettings,
  type RoomSnapshot,
  type RoomSummary,
  type Schedule,
  type VideoInfo,
  type Visibility,
  type VoiceMode,
} from "@watchalong/shared";
import type { RoomRecord } from "./store.js";
import { keyHash, pickColor, uid } from "./util.js";

/** An error whose message is safe to show to the user. */
export class RoomError extends Error {}

interface InternalMember extends Member {
  clientKey: string;
  sockets: Set<string>;
  /** The one socket (tab) this member uses for voice, if any. */
  voiceSocket: string | null;
}

export interface RoomInit {
  id: string;
  name: string;
  visibility: Visibility;
  passwordHash: string | null;
  /** Secret client key of the creator; they get host whenever they're in the room. */
  ownerKey?: string | null;
  /** Creator fingerprint when the key itself is unknown (a room restored by someone else). */
  ownerHash?: string | null;
  scheduledAt?: number | null;
  scheduledVideo?: VideoInfo | null;
  startedAt?: number | null;
  createdAt?: number;
  controls?: ControlMode;
  voice?: VoiceMode;
}

export class Room {
  readonly id: string;
  readonly createdAt: number;
  readonly ownerKey: string | null;
  readonly ownerHash: string | null;
  scheduledAt: number | null;
  scheduledVideo: VideoInfo | null;
  startedAt: number | null;
  name: string;
  visibility: Visibility;
  /** Only the host (and moderators they appoint) add and control videos by default. */
  controls: ControlMode = "staff";
  voice: VoiceMode = "speakers";
  passwordHash: string | null;

  /** Epoch ms when the room last became empty (null while anyone is connected). */
  emptySince: number | null = Date.now();

  private members = new Map<string, InternalMember>();
  private byClient = new Map<string, string>();
  private banned = new Set<string>();
  private queue: QueueItem[] = [];
  private messages: ChatMessage[] = [];
  private typing = new Map<string, number>();
  private lastEndedLoadId = 0;
  /** Whoever restored the room after a restart holds host until the creator returns, then gets this role back. */
  private standIn: { id: string; role: Role } | null = null;
  private playback: PlaybackState = { video: null, playing: false, position: 0, updatedAt: Date.now(), loadId: 0 };

  constructor(init: RoomInit) {
    this.id = init.id;
    this.name = init.name;
    this.visibility = init.visibility;
    this.passwordHash = init.passwordHash;
    this.ownerKey = init.ownerKey ?? null;
    this.ownerHash = this.ownerKey ? keyHash(this.ownerKey) : (init.ownerHash ?? null);
    this.scheduledAt = init.scheduledAt ?? null;
    this.scheduledVideo = init.scheduledVideo ?? null;
    this.startedAt = init.startedAt ?? null;
    this.createdAt = init.createdAt ?? Date.now();
    if (init.controls) this.controls = init.controls;
    if (init.voice) this.voice = init.voice;
    // A party that already started before a restart picks up where it would be now.
    if (this.startedAt !== null) this.startPlayback(this.startedAt);
  }

  static fromRecord(r: RoomRecord): Room {
    return new Room(r);
  }

  record(): RoomRecord {
    return {
      id: this.id,
      name: this.name,
      visibility: this.visibility,
      passwordHash: this.passwordHash,
      controls: this.controls,
      voice: this.voice,
      ownerKey: this.ownerKey,
      createdAt: this.createdAt,
      scheduledAt: this.scheduledAt,
      scheduledVideo: this.scheduledVideo,
      startedAt: this.startedAt,
    };
  }

  // ---------- scheduling ----------

  /** Scheduled and not started yet: the room is a lobby. */
  get upcoming() {
    return this.scheduledAt !== null && this.startedAt === null;
  }

  /** Due to start (the scheduler calls this regularly). */
  isDue(now = Date.now()) {
    return this.upcoming && this.scheduledAt! <= now;
  }

  /**
   * Start the party. On schedule, the clock counts from the scheduled time so late
   * arrivals join in progress; started early by the host, it counts from now.
   */
  start(actorId: string | null, now = Date.now()) {
    if (actorId !== null) {
      const actor = this.members.get(actorId);
      if (actor?.role !== "host") throw new RoomError("Only the host can start the party.");
      if (this.ownerKey && actor.clientKey !== this.ownerKey) {
        throw new RoomError("Only the room creator can start this scheduled party early.");
      }
    }
    if (!this.upcoming) throw new RoomError("This party has already started.");
    const at = actorId === null ? Math.min(now, this.scheduledAt!) : now;
    this.startedAt = at;
    this.startPlayback(at);
  }

  private startPlayback(at: number) {
    if (this.playback.video) return;
    const v = this.scheduledVideo ?? this.queue.shift() ?? null;
    if (!v) return;
    this.playback = {
      video: toVideoInfo(v),
      playing: true,
      position: 0,
      updatedAt: at,
      loadId: this.playback.loadId + 1,
      ...(v.live ? { live: true } : {}),
    };
  }

  // ---------- membership ----------

  isBanned(clientKey: string) {
    return this.banned.has(clientKey);
  }

  memberByClient(clientKey: string): InternalMember | undefined {
    const id = this.byClient.get(clientKey);
    return id ? this.members.get(id) : undefined;
  }

  get(memberId: string): InternalMember | undefined {
    return this.members.get(memberId);
  }

  get onlineCount() {
    let n = 0;
    for (const m of this.members.values()) if (m.online) n++;
    return n;
  }

  /** Add a socket for a client, creating the member if needed. */
  join(clientKey: string, rawName: string, socketId: string): { member: InternalMember; isNew: boolean } {
    if (this.banned.has(clientKey)) throw new RoomError("You were removed from this room.");
    const name = rawName;
    if (name.length < LIMITS.nameMin) throw new RoomError(`Name must be at least ${LIMITS.nameMin} characters.`);

    const taken = [...this.members.values()].some(
      (m) => m.clientKey !== clientKey && m.name.toLowerCase() === name.toLowerCase(),
    );
    if (taken) throw new RoomError("That name is taken in this room. Try another.");

    const existing = this.memberByClient(clientKey);
    if (existing) {
      existing.sockets.add(socketId);
      existing.online = true;
      existing.name = name;
      this.emptySince = null;
      this.reclaimHostIfOwner(existing);
      return { member: existing, isNew: false };
    }

    if (this.members.size >= LIMITS.membersMax) throw new RoomError("This room is full.");

    const hasHost = [...this.members.values()].some((m) => m.role === "host");
    const member: InternalMember = {
      id: uid(6),
      clientKey,
      name,
      color: pickColor([...this.members.values()].map((m) => m.color)),
      role: hasHost ? "viewer" : "host",
      joinedAt: Date.now(),
      online: true,
      chatMod: false,
      speaker: false,
      chatMuted: false,
      inVoice: false,
      micMuted: false,
      handRaised: false,
      sockets: new Set([socketId]),
      voiceSocket: null,
    };
    this.members.set(member.id, member);
    this.byClient.set(clientKey, member.id);
    this.emptySince = null;
    this.reclaimHostIfOwner(member);
    return { member, isNew: true };
  }

  /**
   * A room restored by a non-host whose creator is unknown (no owner on record): the
   * member who was host before the restart takes host back when they return.
   */
  returnHostAfterRestore(m: InternalMember): boolean {
    if (!this.standIn || this.ownerHash || m.role === "host" || m.id === this.standIn.id) return false;
    const standIn = this.members.get(this.standIn.id);
    if (standIn?.role === "host") standIn.role = this.standIn.role;
    m.role = "host";
    this.standIn = null;
    this.syncVoicePermissions();
    return true;
  }

  /** The room's creator always gets host back when they (re)join; a stand-in host becomes a moderator. */
  private reclaimHostIfOwner(m: InternalMember) {
    if (!this.ownerHash || m.role === "host" || keyHash(m.clientKey) !== this.ownerHash) return;
    for (const other of this.members.values()) {
      if (other.role === "host") other.role = this.standIn?.id === other.id ? this.standIn.role : "mod";
    }
    this.standIn = null;
    m.role = "host";
    this.syncVoicePermissions();
  }

  /** Detach a socket. Returns true when the member has no sockets left. */
  detach(memberId: string, socketId: string): boolean {
    const m = this.members.get(memberId);
    if (!m) return false;
    m.sockets.delete(socketId);
    if (m.voiceSocket === socketId) this.leaveVoice(memberId);
    if (m.sockets.size > 0) return false;
    m.online = false;
    this.typing.delete(memberId);
    if (this.onlineCount === 0) this.emptySince = Date.now();
    return true;
  }

  /** Remove a member entirely. Returns the member promoted to host, if any. */
  remove(memberId: string): { removed?: InternalMember; promoted?: InternalMember } {
    const m = this.members.get(memberId);
    if (!m) return {};
    this.members.delete(memberId);
    this.byClient.delete(m.clientKey);
    this.typing.delete(memberId);
    if (this.members.size === 0 && this.emptySince === null) this.emptySince = Date.now();
    let promoted: InternalMember | undefined;
    if (m.role === "host") promoted = this.promoteSuccessor();
    this.syncVoicePermissions();
    return { removed: m, promoted };
  }

  /** Hand host to the best remaining member: online mods first, then longest-present online member. */
  promoteSuccessor(): InternalMember | undefined {
    const candidates = [...this.members.values()].sort((a, b) => {
      const score = (m: InternalMember) => (m.online ? 0 : 2) + (m.role === "mod" ? 0 : 1);
      return score(a) - score(b) || a.joinedAt - b.joinedAt;
    });
    const next = candidates[0];
    if (next) next.role = "host";
    return next;
  }

  kick(actorId: string, targetId: string): InternalMember {
    const actor = this.requireStaff(actorId);
    const target = this.members.get(targetId);
    if (!target) throw new RoomError("That person already left.");
    if (target.id === actor.id) throw new RoomError("You can't remove yourself.");
    if (target.role === "host" || (target.role === "mod" && actor.role !== "host"))
      throw new RoomError("You can't remove someone with an equal or higher role.");
    this.banned.add(target.clientKey);
    this.remove(target.id);
    return target;
  }

  /** Admin panel: remove anyone (even the host) and keep them out of this room. */
  adminKick(targetId: string): { target: InternalMember; promoted?: InternalMember } {
    const target = this.members.get(targetId);
    if (!target) throw new RoomError("That person already left.");
    this.banned.add(target.clientKey);
    const { promoted } = this.remove(target.id);
    return { target, promoted };
  }

  setRole(actorId: string, targetId: string, role: "mod" | "viewer"): InternalMember {
    const actor = this.members.get(actorId);
    if (actor?.role !== "host") throw new RoomError("Only the host can change roles.");
    const target = this.members.get(targetId);
    if (!target || target.role === "host") throw new RoomError("Can't change that person's role.");
    target.role = role;
    this.syncVoicePermissions();
    return target;
  }

  transferHost(actorId: string, targetId: string): InternalMember {
    const actor = this.members.get(actorId);
    if (actor?.role !== "host") throw new RoomError("Only the host can transfer host.");
    const target = this.members.get(targetId);
    if (!target || target.id === actor.id) throw new RoomError("Pick someone else in the room.");
    actor.role = "mod";
    target.role = "host";
    this.syncVoicePermissions();
    return target;
  }

  updateSettings(
    actorId: string,
    s: { name?: string; visibility?: Visibility; controls?: ControlMode; voice?: VoiceMode },
  ) {
    const actor = this.members.get(actorId);
    if (actor?.role !== "host") throw new RoomError("Only the host can change room settings.");
    if (s.name !== undefined) this.name = s.name;
    if (s.visibility !== undefined) this.visibility = s.visibility;
    if (s.controls !== undefined) this.controls = s.controls;
    if (s.voice !== undefined) {
      this.voice = s.voice;
      this.syncVoicePermissions();
    }
  }

  /**
   * Grant or revoke the extra roles. The host can grant anything; moderators can
   * only hand out Speaker, and only to people below them.
   */
  grant(actorId: string, targetId: string, g: { chatMod?: boolean; speaker?: boolean }): InternalMember {
    const actor = this.requireStaff(actorId);
    const target = this.members.get(targetId);
    if (!target) throw new RoomError("That person already left.");
    if (g.chatMod !== undefined) {
      if (actor.role !== "host") throw new RoomError("Only the host can make chat moderators.");
      target.chatMod = g.chatMod;
    }
    if (g.speaker !== undefined) {
      if (actor.role !== "host" && target.role !== "viewer") throw new RoomError("Only the host can change that.");
      target.speaker = g.speaker;
      if (g.speaker) target.handRaised = false;
    }
    this.syncVoicePermissions();
    return target;
  }

  /** Mute or unmute someone in text chat. */
  setChatMuted(actorId: string, targetId: string, muted: boolean): InternalMember {
    const actor = this.requireMember(actorId);
    if (!canModerateChat(actor)) throw new RoomError("Only moderators can mute people in chat.");
    const target = this.members.get(targetId);
    if (!target || target.id === actor.id) throw new RoomError("Pick someone else.");
    const rank = (m: InternalMember) => (m.role === "host" ? 3 : m.role === "mod" ? 2 : m.chatMod ? 1 : 0);
    if (rank(target) >= rank(actor)) throw new RoomError("You can't mute someone with an equal or higher role.");
    target.chatMuted = muted;
    return target;
  }

  // ---------- permissions ----------

  requireMember(id: string): InternalMember {
    const m = this.members.get(id);
    if (!m) throw new RoomError("You're not in this room.");
    return m;
  }

  requireStaff(id: string): InternalMember {
    const m = this.requireMember(id);
    if (!isStaff(m.role)) throw new RoomError("Only the host or moderators can do that.");
    return m;
  }

  requireControl(id: string): InternalMember {
    const m = this.requireMember(id);
    if (!canControl(m.role, this.controls)) throw new RoomError("The host has locked playback controls.");
    return m;
  }

  // ---------- playback ----------

  private clampPos(p: number) {
    return Number.isFinite(p) ? Math.min(Math.max(0, p), 24 * 3600) : 0;
  }

  load(actorId: string, video: VideoInfo) {
    this.requireControl(actorId);
    if (this.upcoming) throw new RoomError("The party hasn't started yet. Add videos to Up Next for now.");
    this.setVideo(video);
  }

  /**
   * Put back what a returning client remembered after a server restart: the video at
   * its position and the queue. Only called on a freshly created room.
   */
  restoreState(
    s: { video: VideoInfo | null; playing: boolean; position: number; live: boolean; queue: VideoInfo[] },
    addedBy: { id: string; name: string; role: Role },
    previousRole: Role,
  ) {
    if (addedBy.role === "host" && previousRole !== "host") this.standIn = { id: addedBy.id, role: previousRole };
    if (s.video) {
      this.playback = {
        video: toVideoInfo(s.video),
        playing: s.playing,
        position: this.clampPos(s.position),
        updatedAt: Date.now(),
        loadId: this.playback.loadId + 1,
        ...(s.live || s.video.live ? { live: true } : {}),
      };
    }
    for (const v of s.queue.slice(0, LIMITS.queueMax)) {
      if (this.queue.some((q) => sameVideo(q, v))) continue;
      this.queue.push({ ...toVideoInfo(v), qid: uid(6), addedBy: addedBy.id, addedByName: addedBy.name, addedAt: Date.now(), votes: [] });
    }
  }

  private setVideo(video: VideoInfo | null) {
    this.playback = {
      video: video && toVideoInfo(video),
      playing: video !== null,
      position: 0,
      updatedAt: Date.now(),
      loadId: this.playback.loadId + 1,
      // Twitch and Kick channels are live from the start.
      ...(video?.live ? { live: true } : {}),
    };
  }

  requireHost(actorId: string): Member {
    const m = this.requireMember(actorId);
    if (m.role !== "host") throw new RoomError("Only the host can control playback.");
    return m;
  }

  play(actorId: string, position: number) {
    this.requireHost(actorId);
    if (!this.playback.video) return;
    this.playback = { ...this.playback, playing: true, position: this.clampPos(position), updatedAt: Date.now() };
  }

  pause(actorId: string, position: number) {
    this.requireHost(actorId);
    if (!this.playback.video) return;
    this.playback = { ...this.playback, playing: false, position: this.clampPos(position), updatedAt: Date.now() };
  }

  seek(actorId: string, position: number) {
    this.requireHost(actorId);
    if (!this.playback.video) return;
    this.playback = { ...this.playback, position: this.clampPos(position), updatedAt: Date.now() };
  }

  setRate(actorId: string, rate: PlaybackRate) {
    this.requireHost(actorId);
    if (!this.playback.video) return;
    const now = Date.now();
    const pos = this.clampPos(expectedPosition(this.playback, now));
    this.playback = { ...this.playback, position: pos, updatedAt: now, playbackRate: rate };
  }

  setCaptions(actorId: string, enabled: boolean) {
    this.requireHost(actorId);
    if (!this.playback.video) return;
    this.playback = { ...this.playback, captions: enabled };
  }

  /**
   * A client reports the current video finished. Several clients report the same
   * end, so only the first report for a given loadId advances the queue. When
   * controls are locked only staff reports count.
   */
  ended(actorId: string, loadId: number): boolean {
    const m = this.requireMember(actorId);
    if (!canControl(m.role, this.controls)) return false;
    if (loadId !== this.playback.loadId || loadId <= this.lastEndedLoadId) return false;
    this.lastEndedLoadId = loadId;
    this.advance();
    return true;
  }

  /** A client detected that the current video is a live stream. Returns true if this is news. */
  markLive(actorId: string, loadId: number): boolean {
    this.requireMember(actorId);
    if (loadId !== this.playback.loadId || !this.playback.video || this.playback.live) return false;
    this.playback = { ...this.playback, live: true };
    return true;
  }

  /** Play the top of the queue, or stop if the queue is empty. */
  advance() {
    const next = this.queue.shift();
    if (next) {
      this.setVideo(next);
    } else if (this.playback.video) {
      this.playback = {
        ...this.playback,
        playing: false,
        position: expectedPosition(this.playback, Date.now()),
        updatedAt: Date.now(),
      };
    }
  }

  skip(actorId: string) {
    this.requireControl(actorId);
    this.lastEndedLoadId = this.playback.loadId;
    this.advance();
  }

  // ---------- queue ----------

  private sortQueue() {
    this.queue.sort((a, b) => b.votes.length - a.votes.length || a.addedAt - b.addedAt);
  }

  enqueue(actorId: string, video: VideoInfo): QueueItem {
    const m = this.requireControl(actorId);
    if (this.queue.length >= LIMITS.queueMax) throw new RoomError("The queue is full.");
    if (this.queue.some((q) => sameVideo(q, video))) throw new RoomError("That video is already queued.");
    const item: QueueItem = {
      ...video,
      qid: uid(6),
      addedBy: m.id,
      addedByName: m.name,
      addedAt: Date.now(),
      votes: [],
    };
    this.queue.push(item);
    this.sortQueue();
    return item;
  }

  /** Nothing playing yet? Start the first queued item right away. */
  autostartIfIdle(): boolean {
    if (this.upcoming || this.playback.video || this.queue.length === 0) return false;
    this.advance();
    return true;
  }

  removeFromQueue(actorId: string, qid: string) {
    const m = this.requireMember(actorId);
    const item = this.queue.find((q) => q.qid === qid);
    if (!item) return;
    if (item.addedBy !== m.id && !isStaff(m.role)) throw new RoomError("You can only remove videos you added.");
    this.queue = this.queue.filter((q) => q.qid !== qid);
  }

  vote(actorId: string, qid: string) {
    this.requireMember(actorId);
    const item = this.queue.find((q) => q.qid === qid);
    if (!item) return;
    item.votes = item.votes.includes(actorId) ? item.votes.filter((v) => v !== actorId) : [...item.votes, actorId];
    this.sortQueue();
  }

  playNow(actorId: string, qid: string) {
    this.requireControl(actorId);
    if (this.upcoming) throw new RoomError("The party hasn't started yet.");
    const idx = this.queue.findIndex((q) => q.qid === qid);
    if (idx < 0) return;
    const [item] = this.queue.splice(idx, 1);
    this.queue.unshift(item);
    this.lastEndedLoadId = this.playback.loadId;
    this.advance();
  }

  clearQueue(actorId: string) {
    this.requireStaff(actorId);
    this.queue = [];
  }

  // ---------- voice ----------

  /** Mic is only heard when permitted; anyone without permission is force-muted. */
  private syncVoicePermissions() {
    for (const m of this.members.values()) {
      if (canSpeak(m, this.voice)) m.handRaised = false;
      else m.micMuted = true;
    }
  }

  voiceParticipants(): InternalMember[] {
    return [...this.members.values()].filter((m) => m.inVoice);
  }

  /** Join voice from a given socket. Returns the ids of people already in voice. */
  joinVoice(memberId: string, socketId: string): string[] {
    const m = this.requireMember(memberId);
    if (!m.inVoice && this.voiceParticipants().length >= LIMITS.voiceMax)
      throw new RoomError(`Voice is full (${LIMITS.voiceMax} people max).`);
    const peers = this.voiceParticipants()
      .filter((p) => p.id !== memberId)
      .map((p) => p.id);
    m.inVoice = true;
    m.voiceSocket = socketId;
    m.micMuted = !canSpeak(m, this.voice);
    return peers;
  }

  leaveVoice(memberId: string) {
    const m = this.members.get(memberId);
    if (!m) return;
    m.inVoice = false;
    m.voiceSocket = null;
    m.handRaised = false;
  }

  setMicMuted(memberId: string, muted: boolean) {
    const m = this.requireMember(memberId);
    if (!m.inVoice) return;
    if (!muted && !canSpeak(m, this.voice)) throw new RoomError("Raise your hand to ask to speak.");
    m.micMuted = muted;
  }

  setHand(memberId: string, raised: boolean) {
    const m = this.requireMember(memberId);
    m.handRaised = raised && m.inVoice && !canSpeak(m, this.voice);
  }

  // ---------- chat ----------

  chat(actorId: string | null, kind: ChatKind, text: string, replyToId?: string): ChatMessage {
    const m = actorId ? this.requireMember(actorId) : null;
    if (m?.chatMuted) throw new RoomError("A moderator muted you in chat.");
    const original = replyToId ? this.messages.find((x) => x.id === replyToId && !x.deleted && x.kind !== "system") : undefined;
    const msg: ChatMessage = {
      id: uid(8),
      kind,
      memberId: m?.id ?? null,
      name: m?.name ?? "",
      color: m?.color ?? "",
      text,
      ts: Date.now(),
      ...(original && {
        replyTo: {
          id: original.id,
          memberId: original.memberId,
          name: original.name,
          text: original.kind === "gif" ? "GIF" : original.text.slice(0, LIMITS.replyPreview),
        },
      }),
    };
    this.messages.push(msg);
    if (this.messages.length > LIMITS.chatHistory) this.messages.splice(0, this.messages.length - LIMITS.chatHistory);
    return msg;
  }

  /**
   * Toggle a Tapback on a message. Each person has at most one per message:
   * choosing the same one removes it, choosing another replaces it.
   */
  tapback(actorId: string, messageId: string, emoji: string): Record<string, string[]> | null {
    this.requireMember(actorId);
    const msg = this.messages.find((x) => x.id === messageId);
    if (!msg || msg.deleted || msg.kind === "system") return null;
    const r: Record<string, string[]> = {};
    let hadSame = false;
    for (const [e, ids] of Object.entries(msg.reactions ?? {})) {
      if (e === emoji && ids.includes(actorId)) hadSame = true;
      const rest = ids.filter((id) => id !== actorId);
      if (rest.length) r[e] = rest;
    }
    if (!hadSame) r[emoji] = [...(r[emoji] ?? []), actorId];
    msg.reactions = r;
    return r;
  }

  /** Delete a message: your own, or anyone's if you moderate chat. */
  deleteMessage(actorId: string, messageId: string): boolean {
    const actor = this.requireMember(actorId);
    const msg = this.messages.find((x) => x.id === messageId);
    if (!msg || msg.deleted || msg.kind === "system") return false;
    if (msg.memberId !== actor.id && !canModerateChat(actor)) throw new RoomError("You can only delete your own messages.");
    msg.deleted = true;
    msg.text = "";
    msg.replyTo = undefined;
    msg.reactions = undefined;
    // Quotes of the deleted message shouldn't keep its text either.
    for (const x of this.messages) if (x.replyTo?.id === messageId) x.replyTo = { ...x.replyTo, text: "" };
    return true;
  }

  system(text: string): ChatMessage {
    return this.chat(null, "system", text);
  }

  /** Update typing state; returns the current list of typing member ids. */
  setTyping(memberId: string, typing: boolean): string[] {
    if (typing) this.typing.set(memberId, Date.now() + 5000);
    else this.typing.delete(memberId);
    return this.typingIds();
  }

  /** Expire stale typing flags. Returns true if anything changed. */
  sweepTyping(): boolean {
    const now = Date.now();
    let changed = false;
    for (const [id, exp] of this.typing) if (exp < now) {
      this.typing.delete(id);
      changed = true;
    }
    return changed;
  }

  typingIds() {
    return [...this.typing.keys()];
  }

  // ---------- views ----------

  settings(): RoomSettings {
    return {
      name: this.name,
      visibility: this.visibility,
      hasPassword: !!this.passwordHash,
      controls: this.controls,
      voice: this.voice,
      schedule: this.schedule(),
      owner: this.ownerHash,
    };
  }

  schedule(): Schedule | null {
    return this.scheduledAt === null ? null : { at: this.scheduledAt, video: this.scheduledVideo, startedAt: this.startedAt };
  }

  publicMembers(): Member[] {
    return [...this.members.values()]
      .map(({ clientKey: _k, sockets: _s, voiceSocket: _v, ...pub }) => pub)
      .sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.joinedAt - b.joinedAt);
  }

  queueView(): QueueItem[] {
    return this.queue.map((q) => ({ ...q, votes: [...q.votes] }));
  }

  playbackView(): PlaybackState {
    return { ...this.playback };
  }

  recentMessagesView(limit = 50): ChatMessage[] {
    return this.messages.slice(-limit).map((m) => ({ ...m, reactions: m.reactions && { ...m.reactions } }));
  }

  adminClearQueue() {
    this.queue = [];
  }

  snapshot(): RoomSnapshot {
    return {
      id: this.id,
      settings: this.settings(),
      members: this.publicMembers(),
      queue: this.queueView(),
      playback: this.playbackView(),
      messages: this.messages.slice(-100).map((m) => ({ ...m, reactions: m.reactions && { ...m.reactions } })),
    };
  }

  summary(): RoomSummary {
    return {
      id: this.id,
      name: this.name,
      visibility: this.visibility,
      hasPassword: !!this.passwordHash,
      memberCount: this.onlineCount,
      nowPlaying: this.playback.video,
      createdAt: this.createdAt,
      schedule: this.schedule(),
    };
  }
}

function roleRank(r: Role) {
  return r === "host" ? 0 : r === "mod" ? 1 : 2;
}
