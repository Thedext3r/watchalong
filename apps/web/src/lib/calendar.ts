/** Calendar helpers for scheduled watch parties. Everything runs in the browser. */

const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export interface PartyEvent {
  title: string;
  start: number;
  url: string;
  /** Default length shown in calendars; the party itself has no fixed end. */
  minutes?: number;
}

export function googleCalendarUrl(e: PartyEvent): string {
  const end = e.start + (e.minutes ?? 120) * 60_000;
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${fmt(e.start)}/${fmt(end)}`,
    details: `Join the watch party on Couch: ${e.url}`,
    location: e.url,
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** Download an .ics file (works with Apple Calendar, Outlook and others). */
export function downloadIcs(e: PartyEvent) {
  const end = e.start + (e.minutes ?? 120) * 60_000;
  const esc = (s: string) => s.replace(/[\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Couch//Watch Party//EN",
    "BEGIN:VEVENT",
    `UID:${fmt(e.start)}-${Math.random().toString(36).slice(2)}@couch`,
    `DTSTAMP:${fmt(Date.now())}`,
    `DTSTART:${fmt(e.start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${esc(e.title)}`,
    `DESCRIPTION:${esc(`Join the watch party on Couch: ${e.url}`)}`,
    `URL:${e.url}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT10M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(e.title)} starts in 10 minutes`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = `${e.title.replace(/[^\w ]+/g, "").trim() || "watch-party"}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** "in 2h 5m", "in 45s", "now" */
export function relativeStart(at: number, now: number): string {
  const s = Math.max(0, Math.round((at - now) / 1000));
  if (s === 0) return "now";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `in ${d}d ${h}h`;
  if (h > 0) return `in ${h}h ${m}m`;
  if (m > 0) return `in ${m}m ${s % 60}s`;
  return `in ${s}s`;
}

export function startLabel(at: number): string {
  return new Date(at).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
