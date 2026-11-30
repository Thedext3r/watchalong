"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Room "watch mode": video and chat together, filling the screen.
 *
 * Uses real full screen where the browser allows it on an element (desktop, Android,
 * iPad). iPhone Safari only allows full screen for a bare video element, which would
 * hide our controls and the chat, so there it fills the browser window instead.
 */
export function useWatchMode() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  const canElementFullscreen = () =>
    typeof document !== "undefined" && !!document.fullscreenEnabled && typeof stageRef.current?.requestFullscreen === "function";

  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setActive(false);
  }, []);

  const toggle = useCallback(() => {
    if (active) return exit();
    const el = stageRef.current;
    setActive(true);
    if (el && canElementFullscreen()) {
      // If the browser refuses (no user gesture, etc.) we stay in the window-filling mode.
      void el.requestFullscreen().catch(() => {});
    }
  }, [active, exit]);

  // Leaving full screen with the browser's own controls (Esc, back gesture) ends watch mode.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && canElementFullscreen()) setActive(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Window-filling mode: Esc exits, and the page behind doesn't scroll.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && exit();
    window.addEventListener("keydown", onKey);
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = prev;
    };
  }, [active, exit]);

  return { stageRef, active, toggle, exit };
}
