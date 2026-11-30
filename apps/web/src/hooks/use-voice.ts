"use client";

import { report } from "@/lib/report";
import { canSpeak, type ClientToServerEvents, type Member, type ServerToClientEvents, type VoiceMode, type VoiceSignal } from "@watchalong/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { toast } from "sonner";

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Free public STUN servers. For people behind strict NATs, add a TURN server via
 * NEXT_PUBLIC_ICE_SERVERS (JSON array of RTCIceServer), e.g. from a free tier.
 */
function iceServers(): RTCIceServer[] {
  try {
    const raw = process.env.NEXT_PUBLIC_ICE_SERVERS;
    if (raw) return JSON.parse(raw) as RTCIceServer[];
  } catch {
    /* fall through */
  }
  return [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
}

interface Peer {
  pc: RTCPeerConnection;
  initiator: boolean;
  audio: HTMLAudioElement;
  analyser: AnalyserNode | null;
  /** Candidates that arrived before the remote description. */
  pending: RTCIceCandidateInit[];
}

/** Mic level (RMS) that counts as talking. Low enough for quiet mics and laptop mics. */
const SPEAKING_THRESHOLD = 0.015;
/** Keep someone marked as talking this long after their last loud moment, so it doesn't flicker between words. */
const SPEAKING_HOLD_MS = 500;

/**
 * Voice chat over a WebRTC mesh. The server only relays signaling and is the
 * source of truth for who may speak; each client also mutes any peer that
 * isn't allowed to speak, so permissions hold even against a modified client.
 */
export function useVoice({
  getSocket,
  selfId,
  members,
  voiceMode,
  connected,
}: {
  getSocket: () => TypedSocket | null;
  selfId: string | null;
  members: Member[];
  voiceMode: VoiceMode;
  connected: boolean;
}) {
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [speaking, setSpeaking] = useState<Set<string>>(new Set());
  const peers = useRef(new Map<string, Peer>());
  const localStream = useRef<MediaStream | null>(null);
  const localAnalyser = useRef<AnalyserNode | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const joinedRef = useRef(false);
  const membersRef = useRef(members);
  const sendTrackRef = useRef<MediaStreamTrack | null>(null);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  const self = members.find((m) => m.id === selfId) ?? null;
  const allowed = self ? canSpeak(self, voiceMode) : false;
  const shouldSend = joined && allowed && !!self && !self.micMuted;
  /** Muted (or not allowed to talk) means never shown as talking, even if the mic hears something. */
  const selfMutedRef = useRef(!shouldSend);
  useEffect(() => {
    selfMutedRef.current = !shouldSend;
  }, [shouldSend]);

  const signal = useCallback(
    (to: string, data: VoiceSignal) => getSocket()?.emit("voice:signal", { to, data }),
    [getSocket],
  );

  const makeAnalyser = (stream: MediaStream): AnalyserNode | null => {
    const ctx = audioCtx.current;
    if (!ctx) return null;
    try {
      const src = ctx.createMediaStreamSource(stream);
      const a = ctx.createAnalyser();
      a.fftSize = 512;
      src.connect(a);
      return a;
    } catch {
      return null;
    }
  };

  /** Receiver-side enforcement: only play peers who are allowed to talk and unmuted. */
  const voiceModeRef = useRef(voiceMode);
  useEffect(() => {
    voiceModeRef.current = voiceMode;
  }, [voiceMode]);
  const shouldHear = (id: string) => {
    const m = membersRef.current.find((x) => x.id === id);
    return !!m && canSpeak(m, voiceModeRef.current) && !m.micMuted;
  };

  const closePeer = useCallback((id: string) => {
    const p = peers.current.get(id);
    if (!p) return;
    p.pc.close();
    p.audio.srcObject = null;
    p.audio.remove();
    peers.current.delete(id);
  }, []);

  const createPeer = useCallback(
    (id: string, initiator: boolean): Peer => {
      closePeer(id);
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      const audio = document.createElement("audio");
      audio.autoplay = true;
      audio.setAttribute("playsinline", "");
      audio.muted = !shouldHear(id);
      document.body.appendChild(audio);
      const peer: Peer = { pc, initiator, audio, analyser: null, pending: [] };

      pc.onicecandidate = (e) => {
        if (e.candidate) signal(id, { type: "candidate", candidate: e.candidate.toJSON() });
      };
      pc.ontrack = (e) => {
        const stream = e.streams[0] ?? new MediaStream([e.track]);
        audio.srcObject = stream;
        audio.play().catch(() => {});
        peer.analyser = makeAnalyser(stream);
      };
      pc.onconnectionstatechange = async () => {
        if (pc.connectionState === "failed") report("voice.peer_failed", "Voice connection to a peer failed", { detail: `initiator=${peer.initiator}` });
        if (pc.connectionState === "failed" && peer.initiator && joinedRef.current) {
          try {
            const offer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(offer);
            signal(id, { type: "offer", sdp: offer.sdp ?? "" });
          } catch {
            /* the members sweep will retry */
          }
        }
      };
      peers.current.set(id, peer);
      return peer;
    },
    [closePeer, signal],
  );

  /** Offer a connection to someone already in voice. We always send on one audio transceiver. */
  const callPeer = useCallback(
    async (id: string) => {
      const peer = createPeer(id, true);
      const t = peer.pc.addTransceiver("audio", { direction: "sendrecv" });
      await t.sender.replaceTrack(sendTrackRef.current);
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      signal(id, { type: "offer", sdp: offer.sdp ?? "" });
    },
    [createPeer, signal],
  );

  const onSignal = useCallback(
    async ({ from, data }: { from: string; data: VoiceSignal }) => {
      if (!joinedRef.current) return;
      try {
        if (data.type === "offer") {
          const existing = peers.current.get(from);
          const peer = existing && existing.pc.signalingState !== "closed" ? existing : createPeer(from, false);
          await peer.pc.setRemoteDescription({ type: "offer", sdp: data.sdp });
          const t = peer.pc.getTransceivers()[0];
          if (t) {
            t.direction = "sendrecv";
            await t.sender.replaceTrack(sendTrackRef.current);
          }
          for (const c of peer.pending.splice(0)) await peer.pc.addIceCandidate(c).catch(() => {});
          const answer = await peer.pc.createAnswer();
          await peer.pc.setLocalDescription(answer);
          signal(from, { type: "answer", sdp: answer.sdp ?? "" });
        } else if (data.type === "answer") {
          const peer = peers.current.get(from);
          if (peer && peer.pc.signalingState === "have-local-offer") {
            await peer.pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
            for (const c of peer.pending.splice(0)) await peer.pc.addIceCandidate(c).catch(() => {});
          }
        } else if (data.type === "candidate") {
          const peer = peers.current.get(from);
          if (!peer) return;
          if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.candidate).catch(() => {});
          else peer.pending.push(data.candidate);
        }
      } catch (e) {
        console.warn("voice signaling failed", e);
        report("voice.signaling_failed", e instanceof Error ? e.message : String(e));
      }
    },
    [createPeer, signal],
  );

  // Listen for signaling while in voice.
  useEffect(() => {
    const socket = getSocket();
    if (!joined || !socket) return;
    socket.on("voice:signal", onSignal);
    return () => {
      socket.off("voice:signal", onSignal);
    };
  }, [joined, getSocket, onSignal]);

  const stopMic = () => {
    localStream.current?.getTracks().forEach((t) => t.stop());
    localStream.current = null;
    localAnalyser.current = null;
  };

  const setSendTrack = useCallback(async (track: MediaStreamTrack | null) => {
    sendTrackRef.current = track;
    await Promise.all(
      [...peers.current.values()].map((p) => p.pc.getTransceivers()[0]?.sender.replaceTrack(track).catch(() => {})),
    );
  }, []);

  // Start or stop sending our mic whenever permission or mute state changes.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (shouldSend) {
        if (!localStream.current) {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });
            if (cancelled) return stream.getTracks().forEach((t) => t.stop());
            localStream.current = stream;
            localAnalyser.current = makeAnalyser(stream);
          } catch (e) {
            report("voice.mic_failed", e instanceof Error ? `${e.name}: ${e.message}` : String(e));
            toast.error("Couldn't use your microphone. Check your browser's permission settings.");
            getSocket()?.emit("voice:mute", true);
            return;
          }
        }
        await setSendTrack(localStream.current.getAudioTracks()[0] ?? null);
      } else {
        await setSendTrack(null);
        // Turn the mic off entirely when we can't or don't want to talk, so the browser's mic indicator goes away.
        stopMic();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shouldSend, setSendTrack, getSocket]);

  // Keep the mesh in line with the member list, and enforce speaking permissions on playback.
  useEffect(() => {
    if (!joined) return;
    const inVoice = new Map(members.filter((m) => m.inVoice && m.id !== selfId).map((m) => [m.id, m]));
    for (const id of [...peers.current.keys()]) if (!inVoice.has(id)) closePeer(id);
    for (const [id, m] of inVoice) {
      const p = peers.current.get(id);
      if (p) p.audio.muted = !canSpeak(m, voiceMode) || m.micMuted;
    }
  }, [members, joined, selfId, voiceMode, closePeer]);

  // Speaking indicators.
  useEffect(() => {
    if (!joined) return;
    const buf = new Float32Array(512);
    const level = (a: AnalyserNode | null) => {
      if (!a) return 0;
      a.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      return Math.sqrt(sum / buf.length);
    };
    const lastLoud = new Map<string, number>();
    const t = setInterval(() => {
      // A context the browser paused would read silence and hide every indicator.
      if (audioCtx.current?.state === "suspended") audioCtx.current.resume().catch(() => {});
      const now = Date.now();
      if (selfId && localStream.current && !selfMutedRef.current && level(localAnalyser.current) > SPEAKING_THRESHOLD)
        lastLoud.set(selfId, now);
      for (const [id, p] of peers.current) if (!p.audio.muted && level(p.analyser) > SPEAKING_THRESHOLD) lastLoud.set(id, now);
      const next = new Set<string>();
      for (const [id, at] of lastLoud) {
        if (now - at <= SPEAKING_HOLD_MS) next.add(id);
        else lastLoud.delete(id);
      }
      if (selfId && selfMutedRef.current) next.delete(selfId);
      setSpeaking((prev) => (prev.size === next.size && [...next].every((x) => prev.has(x)) ? prev : next));
    }, 100);
    return () => clearInterval(t);
  }, [joined, selfId]);

  const teardown = useCallback(() => {
    joinedRef.current = false;
    for (const id of [...peers.current.keys()]) closePeer(id);
    stopMic();
    sendTrackRef.current = null;
    audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
    setJoined(false);
    setSpeaking(new Set());
  }, [closePeer]);

  const join = useCallback(async () => {
    const socket = getSocket();
    if (!socket || joinedRef.current) return;
    setJoining(true);
    // Created inside the click so browsers allow audio playback.
    audioCtx.current = new AudioContext();
    const res = await socket
      .timeout(10_000)
      .emitWithAck("voice:join")
      .catch(() => ({ ok: false as const, error: "The server didn't respond." }));
    setJoining(false);
    if (!res.ok) {
      toast.error(res.error);
      audioCtx.current?.close().catch(() => {});
      audioCtx.current = null;
      return;
    }
    joinedRef.current = true;
    setJoined(true);
    // We joined last, so we call everyone already here; they answer.
    for (const id of res.peers) callPeer(id).catch(() => {});
  }, [getSocket, callPeer]);

  const leave = useCallback(() => {
    getSocket()?.emit("voice:leave");
    teardown();
  }, [getSocket, teardown]);

  // A dropped connection ends the voice session; the user can rejoin with one click.
  useEffect(() => {
    if (!connected && joinedRef.current) {
      teardown();
      toast("Voice disconnected. Join again when you're back online.");
    }
  }, [connected, teardown]);

  useEffect(() => () => teardown(), [teardown]);

  return {
    selfId,
    joined,
    joining,
    allowed,
    micMuted: self?.micMuted ?? true,
    handRaised: self?.handRaised ?? false,
    speaking,
    join,
    leave,
    setMuted: (muted: boolean) => getSocket()?.emit("voice:mute", muted),
    setHand: (raised: boolean) => getSocket()?.emit("voice:hand", raised),
  };
}

export type VoiceApi = ReturnType<typeof useVoice>;
