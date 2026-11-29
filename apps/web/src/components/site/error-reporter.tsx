"use client";

import { useEffect } from "react";
import { report } from "@/lib/report";

/** Reports uncaught errors and promise rejections in the browser to the server log. */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      // Cross-origin script errors (YouTube, Twitch) carry no details; skip them.
      if (!e.message || e.message === "Script error.") return;
      report("error.window", e.message, { detail: `${e.filename}:${e.lineno}:${e.colno}\n${e.error?.stack ?? ""}` });
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason;
      report("error.unhandled_rejection", r instanceof Error ? r.message : String(r), { detail: r instanceof Error ? r.stack : undefined });
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
