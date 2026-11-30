import { createHash } from "node:crypto";
import { describe } from "./describe.js";
import { errorLogs } from "./error-log.js";

/**
 * One place for server logs. Every event is printed as a single JSON line, so Render's
 * log stream (which survives restarts and redeploys) has the full story and can be
 * searched by event name, room or socket. Warnings and errors also go to the admin
 * panel, and the most recent events of every level are kept for it too.
 *
 * Never log chat text, passwords or client keys. IPs are logged as a short hash.
 */
export type Level = "info" | "warn" | "error";

export interface LogEvent {
  ts: number;
  level: Level;
  event: string;
  /** Plain-English sentence describing what happened. */
  summary: string;
  [field: string]: unknown;
}

const RECENT_MAX = 500;
const recent: LogEvent[] = [];

/** Newest first, for the admin panel. */
export function recentEvents(): LogEvent[] {
  return recent;
}

function errInfo(err: unknown) {
  if (err instanceof Error) return { error: err.message, stack: err.stack?.split("\n").slice(0, 8).join("\n") };
  if (err === undefined) return {};
  return { error: typeof err === "string" ? err : JSON.stringify(err) };
}

export function log(level: Level, event: string, fields: Record<string, unknown> = {}, err?: unknown) {
  const raw = { ...fields, ...errInfo(err) };
  const entry: LogEvent = { ts: Date.now(), level, event, summary: describe(event, raw), ...raw };
  recent.unshift(entry);
  if (recent.length > RECENT_MAX) recent.length = RECENT_MAX;
  let line: string;
  try {
    line = JSON.stringify({ t: new Date(entry.ts).toISOString(), ...entry, ts: undefined });
  } catch {
    line = `{"level":"${level}","event":"${event}","note":"unserializable fields"}`;
  }
  (level === "info" ? console.log : level === "warn" ? console.warn : console.error)(line);
  if (level !== "info") {
    const { ts: _t, level: _l, event: _e, summary, stack, ...rest } = entry;
    const detail = [Object.keys(rest).length ? JSON.stringify(rest) : "", typeof stack === "string" ? stack : ""]
      .filter(Boolean)
      .join("\n");
    errorLogs.record(event, summary, detail || undefined, level);
  }
}

export const logInfo = (event: string, fields?: Record<string, unknown>) => log("info", event, fields);
export const logWarn = (event: string, fields?: Record<string, unknown>, err?: unknown) => log("warn", event, fields, err);
export const logError = (event: string, fields?: Record<string, unknown>, err?: unknown) => log("error", event, fields, err);

/** Short, stable, non-reversible IP fingerprint so logs can link events without storing IPs. */
export function ipTag(ip: string | undefined): string {
  return createHash("sha256").update(`syncd-ip:${ip ?? ""}`).digest("hex").slice(0, 10);
}
