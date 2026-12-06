import { LIMITS, REACTIONS, ROOM_GONE, TAPBACKS, parseMediaUrl, type ClientToServerEvents, type ServerToClientEvents } from "@watchalong/shared";
import type { Server, Socket } from "socket.io";
import { z } from "zod";
import { roomHistory } from "./history.js";
import { deviceConnected, deviceDisconnected, recordLoad, recordPlay } from "./insights.js";
import { ipTag, logError, logInfo, logWarn } from "./log.js";
import type { RoomManager } from "./manager.js";
import { rebuildVideo, restoreSchema } from "./restore.js";
import { RoomError, type Room } from "./room.js";
import { RateLimiter, cleanText, hashPassword, keyHash, verifyPassword } from "./util.js";
import { BAD_LINK, VideoError, fetchMediaInfo } from "./youtube.js";

interface SocketData {
  clientKey: string;
  roomId?: string;
  memberId?: string;
}

export type IO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type S = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

/** How long a disconnected member keeps their seat (and role) before being removed. */
// Long enough for a locked phone, a tunnel or a Wi-Fi/mobile switch: the member keeps
// their seat and role (mod, speaker) and nobody sees "left" and "joined" spam.
const RECONNECT_GRACE_MS = 2 * 60_000;
const SLOW_DOWN = "Slow down a little.";

/** Frequent or private events whose successes aren't logged (failures always are). */
const QUIET_EVENTS = new Set([
  "chat:send",
  "chat:typing",
  "chat:tapback",
  "reaction:send",
  "voice:signal",
  // These log their own, more detailed line on success.
  "room:join",
  "player:load",
]);

const limits = {
  chat: new RateLimiter(8, 1),
  reaction: new RateLimiter(12, 3),
  player: new RateLimiter(20, 2),
  queue: new RateLimiter(10, 0.5),
  join: new RateLimiter(6, 0.2),
  restore: new RateLimiter(3, 0.02),
  /** Restoring creates a room, so it also counts per network like room creation does. */
  restoreIp: new RateLimiter(5, 5 / 60),
  signal: new RateLimiter(200, 50),
};

const schemas = {
  join: z.object({
    roomId: z.string().regex(/^[a-z0-9]{4,16}$/),
    name: z.string().max(100),
    password: z.string().max(LIMITS.passwordMax).optional(),
    restore: restoreSchema.optional(),
    wasHost: z.boolean().optional(),
  }),
  chat: z.object({
    text: z.string().max(2000),
    kind: z.enum(["chat", "me", "gif"]).optional(),
    replyTo: z.string().max(32).optional(),
  }),
  messageId: z.object({ messageId: z.string().max(32) }),
  tapback: z.object({ messageId: z.string().max(32), emoji: z.string().max(8) }),
  grant: z.object({ memberId: z.string().max(32), chatMod: z.boolean().optional(), speaker: z.boolean().optional() }),
  chatMute: z.object({ memberId: z.string().max(32), muted: z.boolean() }),
  signal: z.object({
    to: z.string().max(32),
    data: z.union([
      z.object({ type: z.enum(["offer", "answer"]), sdp: z.string().max(20_000) }),
      z.object({
        type: z.literal("candidate"),
        candidate: z.object({
          candidate: z.string().max(1000).optional(),
          sdpMid: z.string().max(64).nullable().optional(),
          sdpMLineIndex: z.number().int().nullable().optional(),
          usernameFragment: z.string().max(256).nullable().optional(),
        }),
      }),
    ]),
  }),
  position: z.object({ position: z.number().finite() }),
  rate: z.object({ rate: z.union([z.literal(1), z.literal(1.5), z.literal(1.75), z.literal(2)]) }),
  captions: z.object({ enabled: z.boolean() }),
  url: z.object({ url: z.string().min(1).max(500) }),
  qid: z.object({ qid: z.string().max(32) }),
  loadId: z.object({ loadId: z.number().int() }),
  memberId: z.object({ memberId: z.string().max(32) }),
  role: z.object({ memberId: z.string().max(32), role: z.enum(["mod", "viewer"]) }),
  settings: z.object({
    name: z.string().max(200).optional(),
    visibility: z.enum(["public", "private"]).optional(),
    controls: z.enum(["everyone", "staff"]).optional(),
    voice: z.enum(["everyone", "speakers"]).optional(),
    password: z.string().max(LIMITS.passwordMax).nullable().optional(),
  }),
};

export function registerHandlers(io: IO, rooms: RoomManager) {
  const removalTimers = new Map<string, NodeJS.Timeout>();
  const memberIps = new Map<string, string>(); // `${roomId}:${memberId}` -> client IP (admin-only)
  const timerKey = (roomId: string, memberId: string) => `${roomId}:${memberId}`;

  const emitMembers = (room: Room) => io.to(room.id).emit("room:members", room.publicMembers());
  const emitQueue = (room: Room) => io.to(room.id).emit("room:queue", room.queueView());
  // Count each new video once for the admin's "most watched" list, however it started.
  const countedLoad = new Map<string, number>();
  const emitPlayback = (room: Room) => {
    const pb = room.playbackView();
    if (pb.video && countedLoad.get(room.id) !== pb.loadId) {
      countedLoad.set(room.id, pb.loadId);
      recordPlay(pb.video, room.id, room.onlineCount);
      roomHistory.recordVideoPlayed(room.id, pb.video);
    }
    io.to(room.id).emit("room:playback", pb);
  };
  const emitSystem = (room: Room, text: string) => io.to(room.id).emit("chat:message", room.system(text));

  /** Tell everyone a scheduled party just went live, and save the new state. */
  async function announceStart(room: Room) {
    io.to(room.id).emit("room:settings", room.settings());
    io.to(room.id).emit("room:playback", room.playbackView());
    io.to(room.id).emit("room:queue", room.queueView());
    emitSystem(room, "The watch party is live 🎉");
    await rooms.persist(room);
  }

  function removeMember(room: Room, memberId: string, reason: "left" | "kicked") {
    removalTimers.delete(timerKey(room.id, memberId));
    memberIps.delete(timerKey(room.id, memberId));
    const { removed, promoted } = room.remove(memberId);
    if (!removed) return;
    logInfo("member.removed", { room: room.id, member: memberId, reason, promoted: promoted?.id, online: room.onlineCount });
    if (reason === "left") emitSystem(room, `${removed.name} left`);
    if (promoted) emitSystem(room, `${promoted.name} is now the host`);
    emitMembers(room);
    io.to(room.id).emit("chat:typing", room.typingIds());
  }

  /** Detach this socket from its room; optionally remove the member immediately. */
  function leaveCurrent(socket: S, immediate: boolean) {
    const { roomId, memberId } = socket.data;
    socket.data.roomId = undefined;
    socket.data.memberId = undefined;
    if (!roomId || !memberId) return;
    socket.leave(roomId);
    const room = rooms.get(roomId);
    if (!room) return;
    const wasInVoice = room.get(memberId)?.voiceSocket === socket.id;
    const lastSocket = room.detach(memberId, socket.id);
    if (!lastSocket) {
      // Another tab is still connected, but this one may have been the voice tab.
      if (wasInVoice) emitMembers(room);
      return;
    }
    if (immediate) return removeMember(room, memberId, "left");
    emitMembers(room); // show as offline during the grace period
    logInfo("member.offline", { room: roomId, member: memberId, graceMs: RECONNECT_GRACE_MS });
    const key = timerKey(roomId, memberId);
    clearTimeout(removalTimers.get(key));
    removalTimers.set(
      key,
      setTimeout(() => {
        const m = room.get(memberId);
        if (m && !m.online) removeMember(room, memberId, "left");
      }, RECONNECT_GRACE_MS),
    );
  }

  io.on("connection", (socket) => {
    const key = socket.data.clientKey;
    const connectedAt = Date.now();
    const fwd = socket.handshake.headers["x-forwarded-for"];
    const ip = ipTag((Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0].trim() || socket.handshake.address);
    logInfo("socket.connect", { sid: socket.id, ip, transport: socket.conn.transport.name, sockets: io.engine.clientsCount });
    deviceConnected(socket.id, socket.handshake.headers["user-agent"]);
    recordLoad(io.engine.clientsCount, rooms.peopleInRooms());
    socket.conn.once("upgrade", () => logInfo("socket.upgrade", { sid: socket.id, transport: socket.conn.transport.name }));

    /** Resolve the caller's room + member id, or throw. */
    const ctx = () => {
      const room = socket.data.roomId ? rooms.get(socket.data.roomId) : undefined;
      const memberId = socket.data.memberId;
      if (!room || !memberId) throw new RoomError("Join a room first.");
      return { room, memberId };
    };

    /** Wrap a handler: validate input, map RoomErrors to acks or notices. */
    function on<A extends unknown[]>(
      event: keyof ClientToServerEvents,
      fn: (...args: A) => unknown | Promise<unknown>,
    ) {
      socket.on(event, async (...args: unknown[]) => {
        const last = args[args.length - 1];
        const ack = typeof last === "function" ? (last as (r: unknown) => void) : null;
        const t0 = Date.now();
        const where = () => ({ event, sid: socket.id, room: socket.data.roomId, member: socket.data.memberId, ms: Date.now() - t0 });
        try {
          const result = await fn(...(args as A));
          ack?.({ ok: true, ...(result && typeof result === "object" ? result : {}) });
          if (!QUIET_EVENTS.has(event)) logInfo("socket.event", where());
        } catch (e) {
          const msg =
            e instanceof RoomError || e instanceof VideoError
              ? e.message
              : e instanceof z.ZodError
                ? "Invalid request."
                : "Something went wrong.";
          if (e instanceof z.ZodError) {
            logWarn("socket.bad_input", { ...where(), issues: e.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`) });
          } else if (e instanceof RoomError && msg === SLOW_DOWN) {
            logWarn("socket.rate_limited", where());
          } else if (e instanceof RoomError || e instanceof VideoError) {
            logInfo("socket.rejected", { ...where(), reason: msg });
          } else {
            logError("socket.crash", where(), e);
          }
          if (ack) ack({ ok: false, error: msg });
          else socket.emit("server:notice", { level: "error", text: msg });
        }
      });
    }

    const rate = (limiter: RateLimiter) => {
      if (!limiter.take(key)) throw new RoomError(SLOW_DOWN);
    };

    socket.on("time:sync", (ack) => typeof ack === "function" && ack(Date.now()));

    on("room:join", async (raw: unknown) => {
      rate(limits.join);
      const p = schemas.join.parse(raw);
      let room = rooms.get(p.roomId);
      let restored: z.infer<typeof restoreSchema> | null = null;
      if (!room && p.restore) {
        // The room was lost (usually a server restart or redeploy): bring it back from
        // what this member remembers, so a deploy doesn't end everyone's party.
        const r = p.restore;
        if (r.hasPassword && !p.password) throw new RoomError(ROOM_GONE);
        rate(limits.restore);
        if (!limits.restoreIp.take(ip)) throw new RoomError(SLOW_DOWN);
        const res = await rooms.restore(p.roomId, {
          name: cleanText(r.name, LIMITS.roomNameMax),
          visibility: r.visibility,
          password: r.hasPassword ? p.password : undefined,
          ownerKey: r.wasHost && (!r.owner || r.owner === keyHash(key)) ? key : null,
          ownerHash: r.owner,
          controls: r.controls,
          voice: r.voice,
          scheduledAt: r.scheduledAt,
          scheduledVideo: r.scheduledVideo && rebuildVideo(r.scheduledVideo),
          startedAt: r.startedAt,
        });
        room = res.room;
        if (res.restored) restored = r;
      }
      if (!room) throw new RoomError(ROOM_GONE);

      const name = cleanText(p.name, LIMITS.nameMax);
      const returning = room.memberByClient(key);
      if (room.isBanned(key)) throw new RoomError("You were removed from this room.");
      if (room.passwordHash && !returning) {
        if (!p.password) throw new RoomError("PASSWORD_REQUIRED");
        if (!(await verifyPassword(p.password, room.passwordHash))) throw new RoomError("Wrong password.");
      }

      if (socket.data.roomId && socket.data.roomId !== room.id) leaveCurrent(socket, true);
      const { member, isNew } = room.join(key, name, socket.id);
      clearTimeout(removalTimers.get(timerKey(room.id, member.id)));
      removalTimers.delete(timerKey(room.id, member.id));

      socket.data.roomId = room.id;
      socket.data.memberId = member.id;
      await socket.join(room.id);

      if (restored) {
        room.restoreState(
          {
            video: restored.video && rebuildVideo(restored.video),
            playing: restored.playing,
            position: restored.position,
            live: restored.live,
            queue: restored.queue.map(rebuildVideo).filter((v) => v !== null),
          },
          member,
          restored.role,
        );
        emitSystem(room, "Reconnected after a server restart. The party picks up where it left off.");
        logWarn("room.restored", {
          room: room.id,
          by: member.id,
          wasHost: restored.wasHost,
          role: member.role,
          video: restored.video ? `${restored.video.provider ?? "youtube"}:${restored.video.videoId}` : null,
          queue: restored.queue.length,
        });
      } else if (isNew) emitSystem(room, `${member.name} joined`);
      recordLoad(io.engine.clientsCount, rooms.peopleInRooms());
      if (!restored && (p.wasHost || p.restore?.wasHost) && room.returnHostAfterRestore(member)) {
        logInfo("room.host_returned", { room: room.id, member: member.id });
        emitSystem(room, `${member.name} is the host again`);
      }
      logInfo("room.join", { room: room.id, member: member.id, sid: socket.id, isNew, role: member.role, online: room.onlineCount });
      const fwd = socket.handshake.headers["x-forwarded-for"];
      const memberIp = ((Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0].trim() || socket.handshake.address || "").replace(/^::ffff:/, "");
      if (memberIp && memberIp !== "unknown") memberIps.set(timerKey(room.id, member.id), memberIp);
      roomHistory.recordMemberJoined(room.id, member.name, member.role, room.onlineCount, {
        name: room.name,
        visibility: room.visibility,
        hasPassword: !!room.passwordHash,
        createdAt: room.createdAt,
      });
      emitMembers(room);
      return { selfId: member.id, snapshot: room.snapshot() };
    });

    on("room:leave", () => leaveCurrent(socket, true));

    on("room:start", async () => {
      const { room, memberId } = ctx();
      room.start(memberId);
      await announceStart(room);
    });

    on("room:settings", async (raw: unknown) => {
      const p = schemas.settings.parse(raw);
      const { room, memberId } = ctx();
      const name = p.name !== undefined ? cleanText(p.name, LIMITS.roomNameMax) || room.name : undefined;
      room.updateSettings(memberId, { name, visibility: p.visibility, controls: p.controls, voice: p.voice });
      if (p.password !== undefined) {
        room.passwordHash = p.password ? await hashPassword(p.password) : null;
      }
      io.to(room.id).emit("room:settings", room.settings());
      await rooms.persist(room);
      if (p.controls) emitSystem(room, p.controls === "staff" ? "Playback is now limited to the host and moderators" : "Everyone can control playback");
      if (p.voice) {
        emitSystem(room, p.voice === "speakers" ? "Only speakers can talk in voice now" : "Everyone can talk in voice now");
        emitMembers(room);
      }
    });

    on("chat:send", (raw: unknown) => {
      rate(limits.chat);
      const p = schemas.chat.parse(raw);
      const { room, memberId } = ctx();
      const text = cleanText(p.text, LIMITS.chatMax);
      if (!text) return;
      if (p.kind === "gif") {
        let valid = false;
        try {
          const u = new URL(text);
          valid = u.protocol === "https:" && /^(?:(?:media\d*|i)\.giphy\.com|(?:media|c)\.tenor\.com)$/i.test(u.hostname);
        } catch {
          valid = false;
        }
        if (!valid) throw new RoomError("Unsupported GIF link.");
      }
      io.to(room.id).emit("chat:message", room.chat(memberId, p.kind ?? "chat", text, p.replyTo));
      io.to(room.id).emit("chat:typing", room.setTyping(memberId, false));
    });

    on("chat:delete", (raw: unknown) => {
      const { messageId } = schemas.messageId.parse(raw);
      const { room, memberId } = ctx();
      if (room.deleteMessage(memberId, messageId)) io.to(room.id).emit("chat:deleted", messageId);
    });

    on("chat:tapback", (raw: unknown) => {
      const p = schemas.tapback.parse(raw);
      if (!(TAPBACKS as readonly string[]).includes(p.emoji)) return;
      if (!limits.reaction.take(key)) return;
      const { room, memberId } = ctx();
      const reactions = room.tapback(memberId, p.messageId, p.emoji);
      if (reactions) io.to(room.id).emit("chat:tapbacks", { messageId: p.messageId, reactions });
    });

    on("chat:typing", (typing: unknown) => {
      const { room, memberId } = ctx();
      const before = room.typingIds().includes(memberId);
      const ids = room.setTyping(memberId, typing === true);
      if (before !== (typing === true)) socket.to(room.id).emit("chat:typing", ids);
    });

    on("reaction:send", (emoji: unknown) => {
      if (typeof emoji !== "string" || !(REACTIONS as readonly string[]).includes(emoji)) return;
      if (!limits.reaction.take(key)) return; // silently drop spam
      const { room, memberId } = ctx();
      io.to(room.id).emit("reaction", { emoji, memberId, id: Math.random().toString(36).slice(2) });
    });

    // ----- playback -----

    on("player:load", async (raw: unknown) => {
      rate(limits.queue);
      const { url } = schemas.url.parse(raw);
      const { room, memberId } = ctx();
      room.requireControl(memberId);
      const ref = parseMediaUrl(url);
      if (!ref) throw new RoomError(BAD_LINK);
      const video = await fetchMediaInfo(ref);
      const m = room.requireMember(memberId);
      room.load(memberId, video);
      emitPlayback(room);
      emitSystem(room, `${m.name} started “${video.title}”`);
      logInfo("player.load", { room: room.id, member: memberId, video: `${video.provider ?? "youtube"}:${video.videoId}` });
    });

    for (const action of ["play", "pause", "seek"] as const) {
      on(`player:${action}`, (raw: unknown) => {
        rate(limits.player);
        const { position } = schemas.position.parse(raw);
        const { room, memberId } = ctx();
        room[action](memberId, position);
        emitPlayback(room);
      });
    }

    on("player:rate", (raw: unknown) => {
      rate(limits.player);
      const { rate: nextRate } = schemas.rate.parse(raw);
      const { room, memberId } = ctx();
      room.setRate(memberId, nextRate);
      emitPlayback(room);
    });

    on("player:captions", (raw: unknown) => {
      rate(limits.player);
      const { enabled } = schemas.captions.parse(raw);
      const { room, memberId } = ctx();
      room.setCaptions(memberId, enabled);
      emitPlayback(room);
    });

    on("player:ended", (raw: unknown) => {
      const { loadId } = schemas.loadId.parse(raw);
      const { room, memberId } = ctx();
      if (room.ended(memberId, loadId)) {
        emitPlayback(room);
        emitQueue(room);
      }
    });

    on("player:live", (raw: unknown) => {
      const { loadId } = schemas.loadId.parse(raw);
      const { room, memberId } = ctx();
      if (room.markLive(memberId, loadId)) emitPlayback(room);
    });

    // ----- queue -----

    on("queue:add", async (raw: unknown) => {
      rate(limits.queue);
      const { url } = schemas.url.parse(raw);
      const { room, memberId } = ctx();
      room.requireControl(memberId);
      const ref = parseMediaUrl(url);
      if (!ref) throw new RoomError(BAD_LINK);
      const video = await fetchMediaInfo(ref);
      const item = room.enqueue(memberId, video);
      const started = room.autostartIfIdle();
      emitQueue(room);
      if (started) emitPlayback(room);
      emitSystem(room, `${item.addedByName} queued “${item.title}”`);
    });

    on("queue:remove", (raw: unknown) => {
      const { qid } = schemas.qid.parse(raw);
      const { room, memberId } = ctx();
      room.removeFromQueue(memberId, qid);
      emitQueue(room);
    });

    on("queue:vote", (raw: unknown) => {
      rate(limits.player);
      const { qid } = schemas.qid.parse(raw);
      const { room, memberId } = ctx();
      room.vote(memberId, qid);
      emitQueue(room);
    });

    on("queue:playNow", (raw: unknown) => {
      const { qid } = schemas.qid.parse(raw);
      const { room, memberId } = ctx();
      room.playNow(memberId, qid);
      emitQueue(room);
      emitPlayback(room);
    });

    on("queue:skip", () => {
      rate(limits.player);
      const { room, memberId } = ctx();
      const m = room.requireMember(memberId);
      room.skip(memberId);
      emitQueue(room);
      emitPlayback(room);
      emitSystem(room, `${m.name} skipped`);
    });

    on("queue:clear", () => {
      const { room, memberId } = ctx();
      room.clearQueue(memberId);
      emitQueue(room);
    });

    // ----- moderation -----

    on("member:kick", (raw: unknown) => {
      const { memberId: targetId } = schemas.memberId.parse(raw);
      const { room, memberId } = ctx();
      const target = room.kick(memberId, targetId);
      removalTimers.delete(timerKey(room.id, target.id));
      for (const sid of target.sockets) {
        const s = io.sockets.sockets.get(sid);
        if (!s) continue;
        s.emit("room:kicked");
        s.leave(room.id);
        s.data.roomId = undefined;
        s.data.memberId = undefined;
      }
      emitSystem(room, `${target.name} was removed`);
      emitMembers(room);
      emitQueue(room);
    });

    on("member:role", (raw: unknown) => {
      const p = schemas.role.parse(raw);
      const { room, memberId } = ctx();
      const target = room.setRole(memberId, p.memberId, p.role);
      emitMembers(room);
      emitSystem(room, p.role === "mod" ? `${target.name} is now a moderator` : `${target.name} is no longer a moderator`);
    });

    on("member:transferHost", (raw: unknown) => {
      const { memberId: targetId } = schemas.memberId.parse(raw);
      const { room, memberId } = ctx();
      const target = room.transferHost(memberId, targetId);
      emitMembers(room);
      emitSystem(room, `${target.name} is now the host`);
    });

    on("member:grant", (raw: unknown) => {
      const p = schemas.grant.parse(raw);
      const { room, memberId } = ctx();
      const target = room.grant(memberId, p.memberId, { chatMod: p.chatMod, speaker: p.speaker });
      emitMembers(room);
      if (p.chatMod !== undefined)
        emitSystem(room, p.chatMod ? `${target.name} is now a chat moderator` : `${target.name} is no longer a chat moderator`);
      if (p.speaker !== undefined)
        emitSystem(room, p.speaker ? `${target.name} can now speak` : `${target.name} can no longer speak`);
    });

    on("member:chatMute", (raw: unknown) => {
      const p = schemas.chatMute.parse(raw);
      const { room, memberId } = ctx();
      const target = room.setChatMuted(memberId, p.memberId, p.muted);
      emitMembers(room);
      emitSystem(room, p.muted ? `${target.name} was muted in chat` : `${target.name} can chat again`);
    });

    // ----- voice (WebRTC mesh; the server only relays signaling) -----

    on("voice:join", () => {
      const { room, memberId } = ctx();
      const peers = room.joinVoice(memberId, socket.id);
      emitMembers(room);
      return { peers };
    });

    on("voice:leave", () => {
      const { room, memberId } = ctx();
      const m = room.get(memberId);
      if (m?.voiceSocket !== socket.id) return;
      room.leaveVoice(memberId);
      emitMembers(room);
    });

    on("voice:signal", (raw: unknown) => {
      if (!limits.signal.take(key)) return;
      const p = schemas.signal.parse(raw);
      const { room, memberId } = ctx();
      const from = room.get(memberId);
      const to = room.get(p.to);
      if (!from?.inVoice || from.voiceSocket !== socket.id || !to?.inVoice || !to.voiceSocket) return;
      io.to(to.voiceSocket).emit("voice:signal", { from: memberId, data: p.data });
    });

    on("voice:mute", (muted: unknown) => {
      const { room, memberId } = ctx();
      room.setMicMuted(memberId, muted === true);
      emitMembers(room);
    });

    on("voice:hand", (raised: unknown) => {
      const { room, memberId } = ctx();
      room.setHand(memberId, raised === true);
      emitMembers(room);
    });

    socket.on("disconnect", (reason) => {
      // "transport close" = tab closed or network dropped, "ping timeout" = connection went
      // silent (phone sleep, bad network), "server shutting down" = restart/redeploy.
      // Only worth a warning when someone was actually in a room.
      const unexpected = (reason === "ping timeout" || reason === "transport error") && !!socket.data.roomId;
      (unexpected ? logWarn : logInfo)("socket.disconnect", {
        sid: socket.id,
        reason,
        room: socket.data.roomId,
        member: socket.data.memberId,
        secs: Math.round((Date.now() - connectedAt) / 1000),
        sockets: io.engine.clientsCount,
      });
      deviceDisconnected(socket.id, unexpected);
      leaveCurrent(socket, false);
    });
  });

  // Housekeeping: expire typing flags, empty rooms and idle rate-limit buckets.
  const typingTimer = setInterval(() => {
    for (const room of rooms.all()) if (room.sweepTyping()) io.to(room.id).emit("chat:typing", room.typingIds());
  }, 2000);
  // Scheduler: start parties whose time has come. Polling (rather than one timer per
  // room) also covers parties whose start time passed while the server was asleep.
  const scheduleTimer = setInterval(() => {
    for (const room of rooms.all()) {
      if (!room.isDue()) continue;
      try {
        room.start(null);
        logInfo("room.scheduled_start", { room: room.id });
        announceStart(room).catch((e) => logError("schedule.announce_failed", { room: room.id }, e));
      } catch (e) {
        logError("schedule.start_failed", { room: room.id }, e);
      }
    }
  }, 1000);
  const sweepTimer = setInterval(() => {
    for (const id of rooms.sweep()) {
      roomHistory.recordRoomClosed(id);
      logInfo("room.closed", { room: id, reason: "empty for 1 minute", rooms: rooms.size });
    }
    for (const l of Object.values(limits)) l.sweep();
  }, 10_000);

  /** Disconnect a member's sockets from a room (after a kick or the room closing). */
  function detachSockets(roomId: string, socketIds: Iterable<string>, event: "kicked" | "closed", reason = "") {
    for (const sid of socketIds) {
      const s = io.sockets.sockets.get(sid);
      if (!s) continue;
      if (event === "kicked") s.emit("room:kicked");
      else s.emit("room:closed", reason);
      s.leave(roomId);
      s.data.roomId = undefined;
      s.data.memberId = undefined;
    }
  }

  // Actions for the admin panel (the HTTP routes in index.ts check the password).
  const admin = {
    members(roomId: string) {
      return (rooms.get(roomId)?.publicMembers() ?? []).map((m) => ({
        ...m,
        ip: memberIps.get(timerKey(roomId, m.id)),
      }));
    },
    closeRoom(roomId: string, reason: string) {
      const room = rooms.remove(roomId);
      if (!room) throw new RoomError("That room is already gone.");
      const sids = io.sockets.adapter.rooms.get(roomId) ?? new Set<string>();
      detachSockets(roomId, [...sids], "closed", reason);
      for (const m of room.publicMembers()) {
        clearTimeout(removalTimers.get(timerKey(roomId, m.id)));
        removalTimers.delete(timerKey(roomId, m.id));
      }
      countedLoad.delete(roomId);
      logWarn("admin.room_closed", { room: roomId, reason });
    },
    kick(roomId: string, memberId: string) {
      const room = rooms.get(roomId);
      if (!room) throw new RoomError("That room is already gone.");
      const { target, promoted } = room.adminKick(memberId);
      removalTimers.delete(timerKey(room.id, target.id));
      detachSockets(room.id, target.sockets, "kicked");
      emitSystem(room, `${target.name} was removed`);
      if (promoted) emitSystem(room, `${promoted.name} is now the host`);
      emitMembers(room);
      emitQueue(room);
      logWarn("admin.kicked", { room: room.id, member: target.id });
    },
    broadcast(text: string) {
      let n = 0;
      for (const room of rooms.all()) {
        if (room.onlineCount === 0) continue;
        emitSystem(room, `📢 ${text}`);
        n++;
      }
      io.emit("server:notice", { level: "info", text });
      logWarn("admin.broadcast", { rooms: n, text });
      return n;
    },
  };

  const stop = () => {
    clearInterval(typingTimer);
    clearInterval(scheduleTimer);
    clearInterval(sweepTimer);
    for (const t of removalTimers.values()) clearTimeout(t);
  };
  return { stop, admin };
}

export type AdminActions = ReturnType<typeof registerHandlers>["admin"];
