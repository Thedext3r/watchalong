"use client";

import { Info } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { PlayerProps } from "./youtube-player";

// ---------- Twitch embed API (https://dev.twitch.tv/docs/embed/video-and-clips) ----------

interface TwitchApi {
  Player: new (
    elementId: string,
    options: { width: string; height: string; channel: string; parent: string[]; autoplay: boolean; muted: boolean },
  ) => unknown;
}

let twitchPromise: Promise<TwitchApi> | null = null;
function loadTwitch(): Promise<TwitchApi> {
  const w = window as unknown as { Twitch?: TwitchApi };
  if (w.Twitch?.Player) return Promise.resolve(w.Twitch);
  twitchPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://player.twitch.tv/js/embed/v1.js";
    s.async = true;
    s.onload = () => (w.Twitch?.Player ? resolve(w.Twitch) : reject(new Error("Twitch player unavailable")));
    s.onerror = () => {
      twitchPromise = null;
      reject(new Error("Couldn't load the Twitch player."));
    };
    document.head.appendChild(s);
  });
  return twitchPromise;
}

const LIVE_NOTE = "everyone watches live, volume and quality are yours";

function PlayerShell({ children, note }: { children: React.ReactNode; note: string }) {
  const [showNote, setShowNote] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShowNote(false), 7000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-apple-lg">
      {children}
      <div
        className={cn(
          "glass-dark pointer-events-none absolute top-3 left-1/2 z-10 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-white/90 shadow-lg transition-opacity duration-500",
          showNote ? "opacity-100" : "opacity-0",
        )}
      >
        <Info className="size-3.5 shrink-0" />
        <span className="truncate">{note}</span>
      </div>
    </div>
  );
}

/**
 * Twitch channels (BETA). A live stream is already in sync for everyone, so the
 * room just shows it; pause, volume and quality are each viewer's own.
 */
export function TwitchPlayer({ playback }: PlayerProps) {
  const id = `twitch-${useId().replace(/:/g, "")}`;
  const channel = playback.video!.videoId;
  const [error, setError] = useState<string | null>(null);

  // One embed per channel (the parent keys this component by video).
  useEffect(() => {
    let cancelled = false;
    const el = document.getElementById(id);
    loadTwitch()
      .then((T) => {
        if (cancelled || !el) return;
        new T.Player(id, {
          width: "100%",
          height: "100%",
          channel,
          // Twitch only plays on sites listed here, so it must be this page's host.
          parent: [window.location.hostname],
          autoplay: true,
          muted: false,
        });
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      if (el) el.innerHTML = "";
    };
  }, [id, channel]);

  return (
    <PlayerShell note={`Twitch BETA · ${LIVE_NOTE}`}>
      <div id={id} className="absolute inset-0 [&_iframe]:size-full" />
      {error && <p className="absolute inset-0 grid place-items-center p-6 text-center text-[15px] text-white/80">{error}</p>}
    </PlayerShell>
  );
}

/**
 * Kick channels (BETA). Kick has no player API, so it works like Twitch: live for everyone.
 *
 * The iframe is created in an effect rather than rendered: Next keeps pages you
 * leave alive but hidden, and a rendered iframe would keep playing there. Effects
 * are cleaned up when the page is hidden, so the stream stops with it.
 */
export function KickPlayer({ playback }: PlayerProps) {
  const slug = playback.video!.videoId;
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const f = document.createElement("iframe");
    f.src = `https://player.kick.com/${encodeURIComponent(slug)}?autoplay=true`;
    f.title = `${slug} on Kick`;
    f.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
    f.allowFullscreen = true;
    f.className = "absolute inset-0 size-full border-0";
    mount.appendChild(f);
    return () => {
      f.src = "about:blank";
      f.remove();
    };
  }, [slug]);

  return (
    <PlayerShell note={`Kick BETA · ${LIVE_NOTE}`}>
      <div ref={mountRef} className="absolute inset-0" />
    </PlayerShell>
  );
}
