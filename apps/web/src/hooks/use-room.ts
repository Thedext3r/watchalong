"use client";

import {
  expectedPosition,
  type ChatMessage,
  type ClientToServerEvents,
  type Member,
  type PlaybackRate,
  type PlaybackState,
  type Provider,
  type QueueItem,
  ROOM_GONE,
  type RoomRestore,
  type RoomSettings,
  type RoomSnapshot,
  type ServerToClientEvents,
  type SettingsPayload,
} from "@watchalong/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { toast } from "sonner";
import { SERVER_URL } from "@/lib/config";
import {
  forgetRoomMemory,
  getClientKey,
  getRoomPassword,
  loadRoomMemory,
  saveName,
  saveRoomMemory,
  saveRoomPassword,
} from "@/lib/identity";
import { netInfo, report } from "@/lib/report";

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export type RoomStatus =
  | "idle" // waiting for the user to press Join
  | "joining"
  | "joined"
  | "reconnecting"
  | "kicked"
  | "error";

export interface FloatingReaction {
  id: string;
  emoji: string;
  name: string;
  /** Offset in px from the right edge, inside the reaction lane. */
  x: number;
  /** Sideways drift in px over the reaction's lifetime. */
  sway: number;
}

export interface RoomState {
  selfId: string;
  settings: RoomSettings;
  members: Member[];
  queue: QueueItem[];
  playback: PlaybackState;
  messages: ChatMessage[];
  typing: string[];
}

type Result = { ok: true } | { ok: false; error: string };

/**
 * Owns the Socket.IO connection for one room: joining, reconnecting,
 * server-clock estimation and all room state.
 */
export function useRoom(roomId: string) {
  const socketRef = useRef<TypedSocket | null>(null);
  const credsRef = useRef<{ name: string; password?: string } | null>(null);
  const offsetRef = useRef(0);
  const [status, setStatus] = useState<RoomStatus>("idle");
  const [connected, setConnected] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  /** Set when the room was closed (by an admin) while we were in it. */
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [state, setState] = useState<RoomState | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const membersRef = useRef<Member[]>([]);
  // Connection diagnostics for the server log.
  const connectedAtRef = useRef(0);
  const downSinceRef = useRef<number | null>(null);
  const pendingDisconnectRef = useRef<string | null>(null);
  const connectErrorsRef = useRef(0);

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  // The latest room state, kept so a room lost in a server restart can be brought back.
  const stateRef = useRef<RoomState | null>(null);
  const savedAtRef = useRef(0);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  /** What this browser remembers of the room, in the shape the server restores from. */
  const buildRestore = useCallback((): RoomRestore | null => {
    const s = stateRef.current;
    if (!s) return null;
    const vid = (v: { provider?: Provider; videoId: string; title: string; author: string }) => ({
      provider: v.provider,
      videoId: v.videoId,
      title: v.title,
      author: v.author,
    });
    const p = s.playback;
    return {
      name: s.settings.name,
      visibility: s.settings.visibility,
      hasPassword: s.settings.hasPassword,
      controls: s.settings.controls,
      voice: s.settings.voice,
      wasHost: s.members.find((m) => m.id === s.selfId)?.role === "host",
      owner: s.settings.owner ?? null,
      role: s.members.find((m) => m.id === s.selfId)?.role ?? "viewer",
      scheduledAt: s.settings.schedule?.at ?? null,
      startedAt: s.settings.schedule?.startedAt ?? null,
      scheduledVideo: s.settings.schedule?.video ? vid(s.settings.schedule.video) : null,
      video: p.video ? vid(p.video) : null,
      live: !!p.live,
      playing: p.playing,
      position: expectedPosition(p, Date.now() + offsetRef.current),
      queue: s.queue.map(vid),
    };
  }, []);

  const applySnapshot = useCallback((selfId: string, s: RoomSnapshot) => {
    membersRef.current = s.members;
    setState({
      selfId,
      settings: s.settings,
      members: s.members,
      queue: s.queue,
      playback: s.playback,
      messages: s.messages,
      typing: [],
    });
  }, []);

  /** NTP-style clock offset: keep the sample with the smallest round trip. */
  const syncClock = useCallback(async (socket: TypedSocket) => {
    let best = { rtt: Infinity, offset: 0 };
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      const server = await new Promise<number | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), 3000);
        socket.emit("time:sync", (n) => {
          clearTimeout(timer);
          resolve(n);
        });
      });
      const t1 = Date.now();
      if (server === null) continue;
      const rtt = t1 - t0;
      if (rtt < best.rtt) best = { rtt, offset: server - (t0 + rtt / 2) };
    }
    if (best.rtt !== Infinity) offsetRef.current = best.offset;
  }, []);

  const doJoin = useCallback(
    async (socket: TypedSocket, creds: { name: string; password?: string }, restore?: RoomRestore, wasHost?: boolean): Promise<Result> => {
      const res = await socket.timeout(10_000).emitWithAck("room:join", { roomId, ...creds, restore, wasHost }).catch(() => ({
        ok: false as const,
        error: "The server didn't respond. Try again.",
      }));
      if (!res.ok) return res;
      applySnapshot(res.selfId, res.snapshot);
      return { ok: true };
    },
    [roomId, applySnapshot],
  );

  /**
   * Rejoin after a reconnect. Temporary failures (slow server, rate limit) are retried
   * instead of giving up. If the room is gone because the server restarted, the host
   * brings it back right away; everyone else gives the host a few seconds to do it
   * (so the host keeps their role), then restores it themselves.
   */
  const rejoin = useCallback(
    async (socket: TypedSocket) => {
      setStatus("reconnecting");
      const startedAt = Date.now();
      const down = downSinceRef.current ? `${Math.round((startedAt - downSinceRef.current) / 1000)}s offline` : "";
      let restoreAt = Infinity; // attempt from which we ask the server to restore the room
      for (let attempt = 0; attempt < 8; attempt++) {
        const creds = credsRef.current;
        if (!creds || !socket.connected) return; // left, or a newer connect will retry
        const restore = attempt >= restoreAt ? (buildRestore() ?? undefined) : undefined;
        const res = await doJoin(socket, creds, restore, buildRestore()?.wasHost || undefined);
        if (res.ok) {
          setStatus("joined");
          report(restore ? "rejoin_restored" : "info.rejoined", restore ? "Room restored after the server lost it" : "Back in the room", {
            detail: `attempts=${attempt + 1} ${down} ${netInfo()}`,
          });
          downSinceRef.current = null;
          return;
        }
        if (res.error.includes("removed")) {
          setJoinError(res.error);
          setStatus("kicked");
          return;
        }
        const permanent =
          res.error === "Wrong password." || res.error === "PASSWORD_REQUIRED" || res.error.includes("full") || res.error.includes("name is taken");
        if (permanent || (res.error === ROOM_GONE && !buildRestore())) {
          report("rejoin_failed", res.error, { detail: `attempt=${attempt + 1} ${down} ${netInfo()}` });
          setJoinError(res.error);
          setStatus("error");
          return;
        }
        report("info.rejoin_retry", res.error, { detail: `attempt=${attempt + 1}` });
        if (res.error === ROOM_GONE && restoreAt === Infinity) {
          // Restore on the next try for the host, after a short wait for everyone else.
          restoreAt = attempt + (buildRestore()?.wasHost ? 1 : 2);
        }
        await new Promise((r) => setTimeout(r, res.error === ROOM_GONE ? 2500 : Math.min(1000 * 2 ** attempt, 8000)));
      }
      report("rejoin_gave_up", "Couldn't get back into the room after 8 tries", { detail: `${down} ${netInfo()}` });
      setJoinError("Couldn't get back into the room. Try joining again.");
      setStatus("error");
    },
    [doJoin, buildRestore],
  );

  // Remember the room on this device (every few seconds while in it), so even a page
  // refresh after a server restart can bring it back.
  useEffect(() => {
    if (status !== "joined" || !state) return;
    const save = () => {
      const r = buildRestore();
      if (r) saveRoomMemory(roomId, r);
      savedAtRef.current = Date.now();
    };
    if (Date.now() - savedAtRef.current > 5000) save();
    const t = setTimeout(save, 5000);
    return () => clearTimeout(t);
  }, [status, state, roomId, buildRestore]);

  // Keep the free Render server awake while anyone is in a room. Render puts it to sleep
  // after 15 minutes without web requests, and it's not certain that live-connection
  // traffic counts, so send a tiny real request every 4 minutes. Costs nothing when
  // nobody is watching, because it only runs inside a room.
  useEffect(() => {
    if (status !== "joined") return;
    const ping = () => fetch(`${SERVER_URL}/health`, { cache: "no-store" }).catch(() => {});
    const t = setInterval(ping, 4 * 60_000);
    return () => clearInterval(t);
  }, [status]);

  // Connection lifecycle.
  useEffect(() => {
    const socket: TypedSocket = io(SERVER_URL, {
      auth: { clientKey: getClientKey() },
      transports: ["websocket", "polling"],
      // Some networks (offices, schools, some mobile carriers) block WebSockets.
      // Without this, those people could never connect; with it, they fall back to polling.
      tryAllTransports: true,
      reconnectionDelayMax: 5000,
    });
    socketRef.current = socket;

    socket.on("connect", async () => {
      setConnected(true);
      connectedAtRef.current = Date.now();
      connectErrorsRef.current = 0;
      if (pendingDisconnectRef.current) {
        report("disconnected", pendingDisconnectRef.current.split(" after")[0], { detail: pendingDisconnectRef.current });
        pendingDisconnectRef.current = null;
      }
      if (credsRef.current) {
        // Transparent rejoin after a network blip or server restart: get back into the
        // room first (the last clock estimate is still good), then refresh the clock.
        await rejoin(socket);
        void syncClock(socket);
      } else {
        await syncClock(socket);
      }
    });
    socket.on("disconnect", (reason) => {
      setConnected(false);
      if (credsRef.current) {
        setStatus("reconnecting");
        downSinceRef.current = Date.now();
        // Sent once we're back online (a beacon can't get out while the network is down).
        if (!pendingDisconnectRef.current) pendingDisconnectRef.current = `${reason} after ${Math.round((Date.now() - connectedAtRef.current) / 1000)}s connected; ${netInfo()}`;
      }
    });
    socket.on("connect_error", (err) => {
      setConnected(false);
      connectErrorsRef.current++;
      // The free server takes ~30s to wake, so only report when it keeps failing.
      if (connectErrorsRef.current === 6) report("connect_failing", err.message, { detail: netInfo() });
    });

    socket.on("room:settings", (settings) => setState((s) => (s ? { ...s, settings } : s)));
    socket.on("room:members", (members) => {
      membersRef.current = members;
      setState((s) => (s ? { ...s, members, typing: s.typing.filter((id) => members.some((m) => m.id === id)) } : s));
    });
    socket.on("room:queue", (queue) => setState((s) => (s ? { ...s, queue } : s)));
    socket.on("room:playback", (playback) => setState((s) => (s ? { ...s, playback } : s)));
    socket.on("chat:message", (m) =>
      setState((s) => (s ? { ...s, messages: [...s.messages.slice(-199), m] } : s)),
    );
    socket.on("chat:typing", (typing) => setState((s) => (s ? { ...s, typing } : s)));
    socket.on("chat:tapbacks", ({ messageId, reactions }) =>
      setState((s) => (s ? { ...s, messages: s.messages.map((m) => (m.id === messageId ? { ...m, reactions } : m)) } : s)),
    );
    socket.on("chat:deleted", (id) =>
      setState((s) =>
        s
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === id
                  ? { ...m, deleted: true, text: "", replyTo: undefined, reactions: undefined }
                  : m.replyTo?.id === id
                    ? { ...m, replyTo: { ...m.replyTo, text: "" } }
                    : m,
              ),
            }
          : s,
      ),
    );
    socket.on("reaction", (r) => {
      const name = membersRef.current.find((m) => m.id === r.memberId)?.name ?? "";
      // Spread bursts across the right-hand lane and give each its own drift.
      const item = { id: r.id, emoji: r.emoji, name, x: Math.round(Math.random() * 56), sway: Math.round((Math.random() - 0.5) * 48) };
      setReactions((list) => [...list.slice(-30), item]);
      setTimeout(() => setReactions((list) => list.filter((x) => x.id !== item.id)), 3200);
    });
    socket.on("room:kicked", () => {
      credsRef.current = null;
      forgetRoomMemory(roomId);
      setStatus("kicked");
    });
    socket.on("room:closed", (reason) => {
      credsRef.current = null;
      forgetRoomMemory(roomId);
      setClosedReason(reason);
      setJoinError(reason);
      setStatus("error");
    });
    socket.on("server:notice", (n) => (n.level === "error" ? toast.error(n.text) : toast(n.text)));

    const resync = setInterval(() => socket.connected && syncClock(socket), 60_000);

    // Phones pause pages in the background, and the connection often dies without the
    // app noticing for a minute or more. When the page comes back (or the network
    // does), check the connection right away and reconnect at once if it's dead.
    let hiddenAt = 0;
    const checkConnection = async (why: string) => {
      if (!credsRef.current) return;
      const alive =
        socket.connected &&
        (await socket
          .timeout(3000)
          .emitWithAck("time:sync")
          .then(() => true)
          .catch(() => false));
      if (alive) return;
      pendingDisconnectRef.current ??= `dead connection found on ${why}; ${netInfo()}`;
      report("info.resume_reconnect", `Reconnecting right away after ${why}`, { detail: netInfo() });
      socket.disconnect();
      socket.connect();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 5000) void checkConnection(`${Math.round((Date.now() - hiddenAt) / 1000)}s in the background`);
    };
    const onOnline = () => void checkConnection("the network came back");
    // Closing the tab or leaving the site: leave right away, so the seat isn't held for
    // the 2-minute grace meant for phones that only went to sleep.
    const onPageHide = (e: PageTransitionEvent) => {
      if (!e.persisted && credsRef.current) socket.emit("room:leave");
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    return () => {
      clearInterval(resync);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", onPageHide);
      if (credsRef.current) socket.emit("room:leave");
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [rejoin, syncClock, roomId]);

  const join = useCallback(
    async (name: string, password?: string) => {
      const socket = socketRef.current;
      if (!socket) return;
      setJoinError(null);
      setStatus("joining");
      const pw = password ?? getRoomPassword(roomId);
      if (!socket.connected) {
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 15_000);
          socket.once("connect", () => {
            clearTimeout(t);
            resolve();
          });
        });
        if (!socket.connected) {
          report("join_unreachable", "Couldn't reach the server within 15s", { detail: netInfo() });
          setStatus("idle");
          setJoinError("Can't reach the server. It may be waking up, so try again in a few seconds.");
          return;
        }
      }
      let res = await doJoin(socket, { name, password: pw });
      const memory = !res.ok && res.error === ROOM_GONE ? loadRoomMemory(roomId) : null;
      if (memory) {
        // The server lost the room (restart) and this page was refreshed: bring it back.
        // Non-hosts give the host a moment to do it first, so the host keeps their role.
        if (!memory.wasHost) {
          await new Promise((r) => setTimeout(r, 3000));
          res = await doJoin(socket, { name, password: pw });
        }
        if (!res.ok && res.error === ROOM_GONE) res = await doJoin(socket, { name, password: pw }, memory, memory.wasHost || undefined);
        report(res.ok ? "rejoin_restored_after_refresh" : "restore_after_refresh_failed", res.ok ? "Room restored from this device" : res.error);
      }
      if (res.ok) {
        credsRef.current = { name, password: pw };
        saveName(name);
        if (pw) saveRoomPassword(roomId, pw);
        setNeedsPassword(false);
        setStatus("joined");
      } else if (res.error === "PASSWORD_REQUIRED") {
        setNeedsPassword(true);
        setStatus("idle");
      } else {
        if (res.error === "Wrong password.") saveRoomPassword(roomId, undefined);
        report("info.join_failed", res.error);
        setJoinError(res.error);
        setStatus(res.error.includes("removed") ? "kicked" : "idle");
      }
    },
    [roomId, doJoin],
  );

  const leave = useCallback(() => {
    credsRef.current = null;
    forgetRoomMemory(roomId);
    socketRef.current?.emit("room:leave");
  }, [roomId]);

  const actions = useMemo(() => {
    const s = () => socketRef.current;
    const withAck = async (p: Promise<Result> | undefined): Promise<boolean> => {
      if (!p) return false;
      const res = await p.catch(() => ({ ok: false as const, error: "The server didn't respond." }));
      if (!res.ok) toast.error(res.error);
      return res.ok;
    };
    const t = () => s()?.timeout(10_000);
    return {
      sendChat: (text: string, kind: "chat" | "me" | "gif" = "chat", replyTo?: string) =>
        withAck(t()?.emitWithAck("chat:send", { text, kind, replyTo })),
      deleteMessage: (messageId: string) => s()?.emit("chat:delete", { messageId }),
      tapback: (messageId: string, emoji: string) => s()?.emit("chat:tapback", { messageId, emoji }),
      grant: (memberId: string, g: { chatMod?: boolean; speaker?: boolean }) => s()?.emit("member:grant", { memberId, ...g }),
      chatMute: (memberId: string, muted: boolean) => s()?.emit("member:chatMute", { memberId, muted }),
      setTyping: (typing: boolean) => s()?.emit("chat:typing", typing),
      react: (emoji: string) => s()?.emit("reaction:send", emoji),
      load: (url: string) => withAck(t()?.emitWithAck("player:load", { url })),
      enqueue: (url: string) => withAck(t()?.emitWithAck("queue:add", { url })),
      play: (position: number) => s()?.emit("player:play", { position }),
      pause: (position: number) => s()?.emit("player:pause", { position }),
      seek: (position: number) => s()?.emit("player:seek", { position }),
      setRate: (rate: PlaybackRate) => s()?.emit("player:rate", { rate }),
      setCaptions: (enabled: boolean) => s()?.emit("player:captions", { enabled }),
      ended: (loadId: number) => s()?.emit("player:ended", { loadId }),
      live: (loadId: number) => s()?.emit("player:live", { loadId }),
      skip: () => s()?.emit("queue:skip"),
      vote: (qid: string) => s()?.emit("queue:vote", { qid }),
      removeFromQueue: (qid: string) => s()?.emit("queue:remove", { qid }),
      playNow: (qid: string) => s()?.emit("queue:playNow", { qid }),
      clearQueue: () => s()?.emit("queue:clear"),
      kick: (memberId: string) => s()?.emit("member:kick", { memberId }),
      setRole: (memberId: string, role: "mod" | "viewer") => s()?.emit("member:role", { memberId, role }),
      transferHost: (memberId: string) => s()?.emit("member:transferHost", { memberId }),
      updateSettings: (p: SettingsPayload) => withAck(t()?.emitWithAck("room:settings", p)),
      startParty: () => withAck(t()?.emitWithAck("room:start")),
    };
  }, []);

  const self = state?.members.find((m) => m.id === state.selfId) ?? null;

  const getSocket = useCallback(() => socketRef.current, []);

  return {
    getSocket,
    status,
    connected,
    joinError,
    closedReason,
    needsPassword,
    state,
    self,
    reactions,
    serverNow,
    join,
    leave,
    actions,
  };
}

export type RoomApi = ReturnType<typeof useRoom>;
