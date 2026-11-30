"use client";

import { expectedPosition, PLAYBACK_RATES, type PlaybackRate } from "@watchalong/shared";
import {
  LoaderCircle,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SERVER_URL } from "@/lib/config";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PlayerProps } from "./youtube-player";

const DRIFT_PLAYING = 1.25;
const DRIFT_PAUSED = 0.5;
const SEEK_COOLDOWN_MS = 1800;
const VOLUME_KEY = "wa:volume";

/**
 * Synced HTML5 player for Google Drive video clips (streamed via our range proxy),
 * with automatic fallback to Drive's /preview iframe if the browser can't decode the file.
 */
export function DrivePlayer({
  playback,
  serverNow,
  canControl,
  isHost = false,
  onPlay,
  onPause,
  onSeek,
  onRate,
  onEnded,
  onSkip,
  hasQueue,
  fullscreen: roomFullscreen,
  onToggleFullscreen,
}: PlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastSeekRef = useRef(0);
  const pbRef = useRef(playback);
  const endedRef = useRef(onEnded);
  const playbackRateRef = useRef<PlaybackRate>(playback.playbackRate ?? 1);

  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [embedFallback, setEmbedFallback] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);
  const [volume, setVolume] = useState(() => {
    try {
      const raw = localStorage.getItem(VOLUME_KEY);
      const v = Number(raw);
      return raw !== null && Number.isFinite(v) && v >= 0 && v <= 100 ? v : 80;
    } catch {
      return 80;
    }
  });
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const fs = onToggleFullscreen ? !!roomFullscreen : fullscreen;
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const playbackRate: PlaybackRate = playback.playbackRate ?? 1;
  const videoId = playback.video?.videoId ?? "";
  const streamUrl = `${SERVER_URL}/api/drive/${encodeURIComponent(videoId)}`;

  useLayoutEffect(() => {
    pbRef.current = playback;
    endedRef.current = onEnded;
    playbackRateRef.current = playback.playbackRate ?? 1;
  });

  const reconcile = useCallback(() => {
    const v = videoRef.current;
    const pb = pbRef.current;
    if (!v || embedFallback || !pb.video) return;

    const target = expectedPosition(pb, serverNow());
    const targetRate = pb.playbackRate ?? 1;
    if (v.playbackRate !== targetRate) v.playbackRate = targetRate;

    const dur = Number.isFinite(v.duration) ? v.duration : 0;
    if (dur > 0) setDuration(dur);

    const canSeek = Date.now() - lastSeekRef.current > SEEK_COOLDOWN_MS && v.readyState >= 1;
    const nearEnd = dur > 0 && target > dur - 1;
    const driftLimit = DRIFT_PLAYING * targetRate;

    if (pb.playing) {
      if (v.paused && v.readyState >= 2) {
        void v.play().catch(() => {
          v.muted = true;
          setMuted(true);
          setBlocked(true);
          void v.play().catch(() => {});
        });
      }
      if (!nearEnd && canSeek && Math.abs(v.currentTime - target) > driftLimit) {
        v.currentTime = Math.max(0, dur ? Math.min(target, dur) : target);
        lastSeekRef.current = Date.now();
      }
    } else {
      if (!v.paused) v.pause();
      if (canSeek && Math.abs(v.currentTime - target) > DRIFT_PAUSED) {
        v.currentTime = Math.max(0, dur ? Math.min(target, dur) : target);
        lastSeekRef.current = Date.now();
      }
    }
  }, [embedFallback, serverNow]);

  useEffect(() => {
    reconcile();
  }, [playback, reconcile]);

  useEffect(() => {
    if (embedFallback) return;
    const tick = setInterval(() => {
      reconcile();
      const v = videoRef.current;
      if (v) setTime(v.currentTime || 0);
    }, 500);
    return () => clearInterval(tick);
  }, [embedFallback, reconcile]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume / 100;
    v.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const togglePlay = useCallback(() => {
    if (!canControl || embedFallback) return;
    const pos = videoRef.current?.currentTime ?? 0;
    if (playback.playing) {
      videoRef.current?.pause();
      onPause(pos);
    } else {
      void videoRef.current?.play().catch(() => {});
      onPlay(pos);
    }
  }, [canControl, embedFallback, playback.playing, onPause, onPlay]);

  const seekTo = useCallback(
    (pos: number) => {
      if (!canControl || embedFallback) return;
      const clamped = Math.max(0, duration ? Math.min(pos, duration) : pos);
      if (videoRef.current) videoRef.current.currentTime = clamped;
      lastSeekRef.current = Date.now();
      setTime(clamped);
      onSeek(clamped);
    },
    [canControl, embedFallback, duration, onSeek],
  );

  const changeVolume = (val: number) => {
    setVolume(val);
    setMuted(val === 0);
    if (val > 0) setBlocked(false);
    try {
      localStorage.setItem(VOLUME_KEY, String(val));
    } catch {}
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (!next) setBlocked(false);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void el.requestFullscreen().catch(() => {});
  };

  const poke = useCallback(() => {
    setControlsVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControlsVisible(false), 2600);
  }, []);

  useEffect(() => () => { if (hideTimer.current) clearTimeout(hideTimer.current); }, []);

  if (embedFallback) {
    return (
      <div ref={containerRef} className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-[var(--shadow-apple-lg)]">
        <iframe
          src={`https://drive.google.com/file/d/${encodeURIComponent(videoId)}/preview`}
          title={playback.video?.title || "Google Drive clip"}
          allow="autoplay; fullscreen"
          allowFullScreen
          className="absolute inset-0 size-full border-0"
        />
        <span className="glass-dark pointer-events-none absolute top-3 left-3 rounded-full px-2.5 py-1 text-[11px] font-medium text-white/85">
          Drive embed (press play manually)
        </span>
      </div>
    );
  }

  const showControls = controlsVisible || !playback.playing;
  const shownTime = scrub ?? time;
  const remaining = Math.max(0, duration - shownTime);
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;
  const glassBtn =
    "grid place-items-center rounded-full text-white transition-[background-color,transform] duration-150 hover:bg-white/15 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-40";

  return (
    <div
      ref={containerRef}
      onMouseMove={poke}
      onMouseLeave={() => playback.playing && setControlsVisible(false)}
      className={cn("relative aspect-video w-full overflow-hidden bg-black select-none", fs ? "rounded-none" : "rounded-2xl shadow-[var(--shadow-apple-lg)]")}
    >
      <video
        ref={videoRef}
        src={streamUrl}
        playsInline
        preload="auto"
        onLoadedMetadata={() => {
          setBuffering(false);
          reconcile();
        }}
        onWaiting={() => setBuffering(true)}
        onPlaying={() => setBuffering(false)}
        onCanPlay={() => setBuffering(false)}
        onEnded={() => endedRef.current(pbRef.current.loadId)}
        onError={() => setEmbedFallback(true)}
        className="size-full object-contain"
      />

      {/* Click shield */}
      <div className="absolute inset-0" onClick={togglePlay} onDoubleClick={toggleFullscreen} aria-hidden />

      {buffering && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <LoaderCircle className="size-9 animate-spin text-white/80" />
        </div>
      )}

      {blocked && (
        <button
          type="button"
          className="glass-dark absolute top-4 left-4 z-20 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white shadow-lg transition-transform active:scale-95"
          onClick={() => {
            setBlocked(false);
            setMuted(false);
          }}
        >
          <VolumeX className="size-4" /> Tap to Unmute
        </button>
      )}

      {/* Center transport */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-8 transition-opacity duration-300 ease-apple sm:gap-14",
          showControls ? "opacity-100" : "opacity-0",
        )}
      >
        {canControl && (
          <button
            type="button"
            aria-label="Back 10 seconds"
            onClick={() => seekTo((videoRef.current?.currentTime ?? 0) - 10)}
            className={cn(glassBtn, "pointer-events-auto size-12 drop-shadow-lg", !showControls && "pointer-events-none")}
          >
            <span className="text-xs font-bold">-10s</span>
          </button>
        )}
        <button
          type="button"
          aria-label={playback.playing ? "Pause" : "Play"}
          onClick={togglePlay}
          disabled={!canControl}
          className={cn(glassBtn, "glass-dark pointer-events-auto size-16 shadow-xl sm:size-[72px]", !showControls && "pointer-events-none")}
        >
          {playback.playing ? <Pause className="size-7 fill-current" /> : <Play className="ml-1 size-7 fill-current" />}
        </button>
        {canControl && (
          <button
            type="button"
            aria-label="Forward 10 seconds"
            onClick={() => seekTo((videoRef.current?.currentTime ?? 0) + 10)}
            className={cn(glassBtn, "pointer-events-auto size-12 drop-shadow-lg", !showControls && "pointer-events-none")}
          >
            <span className="text-xs font-bold">+10s</span>
          </button>
        )}
      </div>

      {/* Bottom glass panel */}
      <div
        className={cn(
          "glass-dark absolute inset-x-3 bottom-3 z-10 rounded-2xl px-3 pt-2 pb-1.5 text-white shadow-xl transition-[opacity,transform] duration-300 ease-apple sm:inset-x-5 sm:bottom-5 sm:px-4",
          showControls ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0",
        )}
        onMouseMove={poke}
      >
        <div className="flex items-center gap-3">
          <span className="w-12 text-right font-mono text-[11px] text-white/80 tabular-nums">{formatTime(shownTime)}</span>
          <Slider
            aria-label="Seek"
            value={[Math.min(shownTime, duration || shownTime)]}
            max={Math.max(duration, 1)}
            step={0.5}
            disabled={!canControl || !duration}
            onValueChange={([v]) => setScrub(v)}
            onValueCommit={([v]) => {
              setScrub(null);
              seekTo(v);
            }}
            className="group/seek flex-1 py-2 [&_[data-slot=slider-range]]:bg-white [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:border-0 [&_[data-slot=slider-thumb]]:bg-white [&_[data-slot=slider-thumb]]:opacity-0 [&_[data-slot=slider-thumb]]:shadow-md hover:[&_[data-slot=slider-thumb]]:opacity-100 [&_[data-slot=slider-track]]:h-1 [&_[data-slot=slider-track]]:bg-white/25 [&_[data-slot=slider-track]]:transition-[height] hover:[&_[data-slot=slider-track]]:h-1.5"
          />
          <span className="w-12 font-mono text-[11px] text-white/60 tabular-nums">-{formatTime(remaining)}</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="group/vol flex items-center">
            <button type="button" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"} className={cn(glassBtn, "size-8")}>
              <VolumeIcon className="size-[18px]" />
            </button>
            <Slider
              aria-label="Volume"
              value={[muted ? 0 : volume]}
              max={100}
              step={1}
              onValueChange={([v]) => changeVolume(v)}
              className="w-0 opacity-0 transition-all duration-300 ease-apple group-focus-within/vol:mx-2 group-focus-within/vol:w-20 group-focus-within/vol:opacity-100 group-hover/vol:mx-2 group-hover/vol:w-20 group-hover/vol:opacity-100 [&_[data-slot=slider-range]]:bg-white [&_[data-slot=slider-thumb]]:size-3 [&_[data-slot=slider-thumb]]:border-0 [&_[data-slot=slider-thumb]]:bg-white [&_[data-slot=slider-track]]:h-1 [&_[data-slot=slider-track]]:bg-white/25"
            />
          </div>
          {!canControl && (
            <span className="ml-1 inline-flex items-center gap-1 text-[11px] font-medium text-white/70">
              <Lock className="size-3" /> Host has the remote
            </span>
          )}
          {canControl && (
            <div className="ml-1 flex items-center gap-0.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => seekTo((videoRef.current?.currentTime ?? 0) - 5)}
                    aria-label="Back 5 seconds"
                    className={cn(glassBtn, "h-8 px-2 font-mono text-[11px] font-semibold tabular-nums")}
                  >
                    -5s
                  </button>
                </TooltipTrigger>
                <TooltipContent>Back 5 seconds</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => seekTo((videoRef.current?.currentTime ?? 0) + 5)}
                    aria-label="Forward 5 seconds"
                    className={cn(glassBtn, "h-8 px-2 font-mono text-[11px] font-semibold tabular-nums")}
                  >
                    +5s
                  </button>
                </TooltipTrigger>
                <TooltipContent>Forward 5 seconds</TooltipContent>
              </Tooltip>
            </div>
          )}
          <div className="ml-auto flex items-center">
            {isHost && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => {
                      const idx = PLAYBACK_RATES.indexOf(playbackRateRef.current);
                      const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
                      playbackRateRef.current = next;
                      lastSeekRef.current = Date.now();
                      if (videoRef.current) videoRef.current.playbackRate = next;
                      onRate?.(next);
                    }}
                    aria-label={`Playback speed ${playbackRate}x`}
                    className={cn(glassBtn, "h-8 min-w-10 px-2 font-mono text-xs font-semibold tabular-nums")}
                  >
                    {playbackRate}x
                  </button>
                </TooltipTrigger>
                <TooltipContent>Playback speed ({playbackRate}x)</TooltipContent>
              </Tooltip>
            )}
            {!isHost && playbackRate !== 1 && (
              <span className="mr-1 inline-flex h-5 items-center rounded-[5px] bg-white/20 px-1.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                {playbackRate}x
              </span>
            )}
            {canControl && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" onClick={onSkip} aria-label="Next" className={cn(glassBtn, "size-8")}>
                    <SkipForward className="size-[18px] fill-current" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>{hasQueue ? "Play next" : "Stop"}</TooltipContent>
              </Tooltip>
            )}
            <button type="button" onClick={onToggleFullscreen ?? toggleFullscreen} aria-label={fs ? "Exit full screen" : "Full screen"} className={cn(glassBtn, "size-8")}>
              {fs ? <Minimize className="size-[18px]" /> : <Maximize className="size-[18px]" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
