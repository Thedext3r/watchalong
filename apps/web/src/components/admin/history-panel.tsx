"use client";

import { Calendar, Clock, History, Lock, Search, Users, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { AdminAnalytics } from "@/lib/api";
import { cn } from "@/lib/utils";

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDuration(start: number, end: number | null): string {
  const ms = Math.max(0, (end ?? Date.now()) - start);
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "<1m";
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

function toLocalDateInput(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function HistoryPanel({ analytics }: { analytics?: AdminAnalytics }) {
  const [query, setQuery] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredRooms = useMemo(() => {
    if (!analytics) return [];
    const q = query.trim().toLowerCase();
    return analytics.rooms.filter((r) => {
      if (selectedDate && toLocalDateInput(r.createdAt) !== selectedDate) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.region.toLowerCase().includes(q) ||
        r.members.some((m) => m.name.toLowerCase().includes(q)) ||
        r.played.some((v) => v.title.toLowerCase().includes(q))
      );
    });
  }, [analytics, query, selectedDate]);

  if (!analytics) {
    return <p className="text-sm text-label-secondary">Update the server to see persistent history and overall stats.</p>;
  }

  const { totals } = analytics;

  return (
    <div className="space-y-4">
      {/* Today vs Overall Summary */}
      <section className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
          <div className="flex items-center justify-between text-xs text-label-secondary">
            <span>Rooms Created</span>
            <Calendar className="size-4 text-primary" />
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{totals.todayRooms}</span>
            <span className="text-xs text-label-secondary">today</span>
            <span className="ml-auto font-mono text-xs font-medium text-foreground tabular-nums">
              {totals.allTimeRooms} overall
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
          <div className="flex items-center justify-between text-xs text-label-secondary">
            <span>Member Joins</span>
            <Users className="size-4 text-system-green" />
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{totals.todayJoins}</span>
            <span className="text-xs text-label-secondary">today</span>
            <span className="ml-auto font-mono text-xs font-medium text-foreground tabular-nums">
              {totals.allTimeJoins} overall
            </span>
          </div>
        </div>
      </section>

      {/* Full Rooms History */}
      <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="size-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold tracking-tight">Rooms History ({analytics.rooms.length})</h2>
              <p className="text-xs text-label-secondary">Every room with timestamps, region, members, and played videos.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-full border border-input bg-background px-2.5 h-8">
              <input
                type="date"
                aria-label="Filter rooms by date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs outline-none"
              />
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate("")}
                  aria-label="Clear date filter"
                  className="text-label-secondary hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-label-secondary" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search room, member, video…"
                className="h-8 w-52 rounded-full border border-input bg-background pr-3 pl-8 text-xs outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>

        {filteredRooms.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-label-secondary">
            No rooms match this search yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredRooms.map((r) => {
              const isOpen = expandedId === r.id;
              return (
                <div key={r.id} className="rounded-xl border border-border/80 bg-fill/30 p-3 text-xs">
                  <div
                    className="flex cursor-pointer flex-wrap items-center justify-between gap-2"
                    onClick={() => setExpandedId(isOpen ? null : r.id)}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{r.name}</span>
                      <code className="rounded bg-fill px-1.5 py-0.5 font-mono text-[11px]">{r.id}</code>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                          r.visibility === "public" ? "bg-primary/10 text-primary" : "bg-fill text-label-secondary",
                        )}
                      >
                        {r.hasPassword && <Lock className="size-2.5" />}
                        {r.visibility}
                      </span>
                      <span className="rounded-full bg-fill px-2 py-0.5 text-[10px] text-label-secondary">
                        {r.region}
                      </span>
                      {r.closedAt === null ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-system-green/15 px-2 py-0.5 text-[10px] font-medium text-system-green">
                          <span className="size-1.5 rounded-full bg-system-green" /> Active
                        </span>
                      ) : (
                        <span className="rounded-full bg-fill px-2 py-0.5 text-[10px] text-label-secondary">Closed</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-label-secondary">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        {formatDateTime(r.createdAt)} · {formatDuration(r.createdAt, r.closedAt)}
                      </span>
                      <span className="font-medium text-foreground">{r.members.length} members</span>
                      <span className="font-medium text-foreground">{r.played.length} played</span>
                    </div>
                  </div>

                  {/* Preview / Expanded Details */}
                  <div className="mt-2.5 grid gap-2 border-t border-border/60 pt-2.5 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-label-secondary">
                        Members (Peak {r.peakMembers})
                      </div>
                      {r.members.length === 0 ? (
                        <p className="text-[11px] text-label-secondary">No members joined</p>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {(isOpen ? r.members : r.members.slice(0, 6)).map((m, idx) => (
                            <span key={`${m.name}-${idx}`} className="rounded-md bg-background px-1.5 py-0.5 text-[11px]">
                              {m.name}
                              {m.role !== "viewer" && <span className="ml-1 text-[10px] text-primary">({m.role})</span>}
                            </span>
                          ))}
                          {!isOpen && r.members.length > 6 && (
                            <span className="text-[11px] text-label-secondary">+{r.members.length - 6} more</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-label-secondary">Played Videos</div>
                      {r.played.length === 0 ? (
                        <p className="text-[11px] text-label-secondary">Nothing played</p>
                      ) : (
                        <ul className="space-y-1">
                          {(isOpen ? r.played : r.played.slice(0, 3)).map((v, idx) => (
                            <li key={`${v.videoId}-${idx}`} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate text-foreground">
                                <span className="mr-1.5 rounded bg-fill px-1 py-px text-[10px] uppercase text-label-secondary">
                                  {v.provider}
                                </span>
                                {v.title}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-label-secondary">
                                {new Date(v.playedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </span>
                            </li>
                          ))}
                          {!isOpen && r.played.length > 3 && (
                            <li className="text-[11px] text-label-secondary">+{r.played.length - 3} more</li>
                          )}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
