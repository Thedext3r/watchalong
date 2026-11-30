import { SERVER_URL } from "./config";

/**
 * Send a problem seen in this browser to the server log, so disconnects, failed
 * rejoins, crashes and player errors on other people's devices can be investigated.
 * Fire-and-forget; never throws. No chat text, names or keys are sent.
 *
 * kind: "info.x" for normal-but-useful events, "error.x" for crashes, anything else is a warning.
 */
const MAX_PER_PAGE = 40;
const DEDUPE_MS = 10_000;
let sent = 0;
const lastSent = new Map<string, number>();

export function report(kind: string, message: string, extra: { detail?: string; room?: string } = {}) {
  try {
    if (typeof window === "undefined" || sent >= MAX_PER_PAGE) return;
    const sig = `${kind}|${message}`;
    const now = Date.now();
    if (now - (lastSent.get(sig) ?? 0) < DEDUPE_MS) return;
    lastSent.set(sig, now);
    sent++;
    const body = JSON.stringify({
      kind: kind.slice(0, 60),
      message: String(message).slice(0, 1000),
      detail: extra.detail?.slice(0, 4000),
      room: extra.room ?? window.location.pathname.match(/^\/r\/([a-z0-9]{4,16})/)?.[1],
      page: window.location.pathname.slice(0, 200),
      ua: navigator.userAgent.slice(0, 300),
    });
    const url = `${SERVER_URL}/api/client-log`;
    // A plain-text beacon is a "simple" request: no CORS preflight, and it survives page unload.
    if (navigator.sendBeacon?.(url, body)) return;
    fetch(url, { method: "POST", body, keepalive: true, mode: "no-cors" }).catch(() => {});
  } catch {
    /* reporting must never break the page */
  }
}

/** Compact description of how the device is connected, for disconnect reports. */
export function netInfo(): string {
  try {
    const c = (navigator as unknown as { connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean } })
      .connection;
    const parts = [
      `online=${navigator.onLine}`,
      `visible=${document.visibilityState}`,
      c?.effectiveType && `net=${c.effectiveType}`,
      c?.rtt !== undefined && `rtt=${c.rtt}ms`,
      c?.downlink !== undefined && `down=${c.downlink}Mbps`,
    ];
    return parts.filter(Boolean).join(" ");
  } catch {
    return "";
  }
}
