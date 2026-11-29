"use client";

import type {
  ChatMessage,
  ClientToServerEvents,
  Member,
  PlaybackState,
  QueueItem,
  RoomSettings,
  RoomSnapshot,
  ServerToClientEvents,
  SettingsPayload,
} from "@watchalong/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { toast } from "sonner";
import { SERVER_URL } from "@/lib/config";
import { getClientKey, getRoomPassword, saveName, saveRoomPassword } from "@/lib/identity";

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
  const [needsPassword, setNeedsPassword] = useState(false);
  const [state, setState] = useState<RoomState | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const membersRef = useRef<Member[]>([]);

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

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
    async (socket: TypedSocket, creds: { name: string; password?: string }): Promise<Result> => {
      const res = await socket.timeout(10_000).emitWithAck("room:join", { roomId, ...creds }).catch(() => ({
        ok: false as const,
        error: "The server didn't respond. Try again.",
      }));
      if (!res.ok) return res;
      applySnapshot(res.selfId, res.snapshot);
      return { ok: true };
    },
    [roomId, applySnapshot],
  );

  // Connection lifecycle.
  useEffect(() => {
    const socket: TypedSocket = io(SERVER_URL, {
      auth: { clientKey: getClientKey() },
      transports: ["websocket", "polling"],
      reconnectionDelayMax: 5000,
    });
    socketRef.current = socket;

    socket.on("connect", async () => {
      setConnected(true);
      await syncClock(socket);
      // Transparent rejoin after a network blip or server restart.
      if (credsRef.current) {
        setStatus("reconnecting");
        const res = await doJoin(socket, credsRef.current);
        if (res.ok) setStatus("joined");
        else {
          setJoinError(res.error);
          setStatus(res.error.includes("removed") ? "kicked" : "error");
        }
      }
    });
    socket.on("disconnect", () => {
      setConnected(false);
      if (credsRef.current) setStatus("reconnecting");
    });
    socket.on("connect_error", () => setConnected(false));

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
      setStatus("kicked");
    });
    socket.on("room:closed", (reason) => {
      credsRef.current = null;
      setJoinError(reason);
      setStatus("error");
    });
    socket.on("server:notice", (n) => (n.level === "error" ? toast.error(n.text) : toast(n.text)));

    const resync = setInterval(() => socket.connected && syncClock(socket), 60_000);

    return () => {
      clearInterval(resync);
      if (credsRef.current) socket.emit("room:leave");
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [doJoin, syncClock]);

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
          setStatus("idle");
          setJoinError("Can't reach the server. It may be waking up, so try again in a few seconds.");
          return;
        }
      }
      const res = await doJoin(socket, { name, password: pw });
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
        setJoinError(res.error);
        setStatus(res.error.includes("removed") ? "kicked" : "idle");
      }
    },
    [roomId, doJoin],
  );

  const leave = useCallback(() => {
    credsRef.current = null;
    socketRef.current?.emit("room:leave");
  }, []);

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
      sendChat: (text: string, kind: "chat" | "me" = "chat", replyTo?: string) =>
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
