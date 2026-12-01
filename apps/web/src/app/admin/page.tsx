"use client";

import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Lock,
  Radio,
  RefreshCw,
  Search,
  Shield,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BroadcastButton, RoomActions } from "@/components/admin/admin-actions";
import { AudiencePanel } from "@/components/admin/audience-panel";
import { HealthPanel, PeaksRow } from "@/components/admin/health-panel";
import { HistoryPanel } from "@/components/admin/history-panel";
import { ModerationPanel } from "@/components/admin/moderation-panel";
import { PlatformVoicePanel } from "@/components/admin/platform-voice-panel";
import { ReportsPanel } from "@/components/admin/reports-panel";
import { RoomInspectorDrawer } from "@/components/admin/room-inspector";
import { WorldTrafficMap } from "@/components/admin/world-traffic-map";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { api, type AdminStats, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

const ADMIN_SESSION_KEY = "wa:admin_pw";

function formatUptime(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [inputPw, setInputPw] = useState("");
  const [authError, setAuthError] = useState("");
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [filter, setFilter] = useState<"all" | "live" | "upcoming" | "idle">("all");
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [clearingErrors, setClearingErrors] = useState(false);
  const [view, setView] = useState<"overview" | "rooms" | "history" | "reports" | "audience" | "health" | "activity" | "logs">("overview");
  const [eventLevel, setEventLevel] = useState<"all" | "problems">("all");
  const [eventQuery, setEventQuery] = useState("");
  const [inspectedRoomId, setInspectedRoomId] = useState<string | null>(null);

  const loadStats = useCallback(async (pw: string, silent = false) => {
    if (!silent) setLoading(true);
    setAuthError("");
    try {
      const data = await api.getAdminStats(pw);
      setStats(data);
      setPassword(pw);
      try {
        sessionStorage.setItem(ADMIN_SESSION_KEY, pw);
      } catch {
        /* ignore */
      }
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setAuthError("Incorrect password.");
        setPassword("");
        setStats(null);
        try {
          sessionStorage.removeItem(ADMIN_SESSION_KEY);
        } catch {
          /* ignore */
        }
      } else {
        setAuthError(e instanceof Error ? e.message : "Could not reach server.");
      }
      return false;
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = sessionStorage.getItem(ADMIN_SESSION_KEY);
    } catch {
      /* ignore */
    }
    if (!saved) return;
    // Load after this render rather than setting state inside the effect body.
    const t = setTimeout(() => void loadStats(saved), 0);
    return () => clearTimeout(t);
  }, [loadStats]);

  useEffect(() => {
    if (!password) return;
    const id = window.setInterval(() => {
      void loadStats(password, true);
    }, 10_000);
    return () => window.clearInterval(id);
  }, [password, loadStats]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputPw.trim() || loading) return;
    await loadStats(inputPw.trim());
  };

  const handleLock = () => {
    setPassword("");
    setStats(null);
    setInputPw("");
    setAuthError("");
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      /* ignore */
    }
  };

  const copyCode = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    } catch {
      /* ignore */
    }
  };

  const handleClearErrors = async () => {
    if (!password || clearingErrors) return;
    setClearingErrors(true);
    try {
      await api.clearAdminErrors(password);
      setStats((cur) => (cur ? { ...cur, errors: [] } : cur));
    } catch {
      /* ignore */
    } finally {
      setClearingErrors(false);
    }
  };

  const filteredRooms = useMemo(() => {
    if (!stats) return [];
    const q = query.trim().toLowerCase();
    return stats.rooms.filter((r) => {
      if (filter === "live" && (r.upcoming || r.memberCount === 0)) return false;
      if (filter === "upcoming" && !r.upcoming) return false;
      if (filter === "idle" && (r.upcoming || r.memberCount > 0)) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q);
    });
  }, [stats, filter, query]);

  if (!stats) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-apple-lg)]"
        >
          <div className="mb-4 flex items-center gap-2.5">
            <div className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <Shield className="size-4" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight">Admin Access</h1>
              <p className="text-xs text-label-secondary">Enter password to view live rooms and traffic.</p>
            </div>
          </div>

          <div className="space-y-3">
            <input
              type="password"
              value={inputPw}
              onChange={(e) => setInputPw(e.target.value)}
              placeholder="Password"
              autoFocus
              required
              className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring/30"
            />
            {authError && <p className="text-xs font-medium text-destructive">{authError}</p>}
            <Button type="submit" className="w-full" disabled={loading || !inputPw.trim()}>
              {loading ? "Checking…" : "Unlock Panel"}
            </Button>
          </div>
        </form>
      </main>
    );
  }

  const countryCount = new Set(stats.traffic.locations.map((l) => l.countryCode)).size;

  return (
    <main className="min-h-screen bg-background px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Shield className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight">Syncd Admin</h1>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-system-green/15 px-2.5 py-0.5 text-[11px] font-medium text-system-green">
                  <span className="size-1.5 animate-pulse rounded-full bg-system-green" />
                  Live
                </span>
              </div>
              <p className="text-xs text-label-secondary">
                Uptime {formatUptime(stats.uptime)} · Auto-refreshes every 10s
                {stats.durable ? " · Redis durable" : " · In-memory"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <BroadcastButton password={password} />
            <Button variant="outline" size="sm" onClick={() => void loadStats(password)} disabled={loading}>
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={handleLock}>
              <Lock className="size-3.5" />
              Lock
            </Button>
          </div>
        </header>

        <SegmentedControl
          aria-label="Admin sections"
          className="max-w-3xl [&_button]:text-[13px]"
          value={view}
          onValueChange={setView}
          items={[
            { value: "overview", label: "Overview" },
            { value: "rooms", label: `Rooms · ${stats.rooms.length}` },
            { value: "history", label: `History · ${stats.analytics?.totals.allTimeRooms ?? 0}` },
            {
              value: "reports",
              label: "Reports",
              badge: (stats.reports ?? []).filter((r) => !r.resolved).length ? (
                <span className="rounded-full bg-destructive px-1.5 text-[10px] leading-4 font-semibold text-white">
                  {(stats.reports ?? []).filter((r) => !r.resolved).length}
                </span>
              ) : undefined,
            },
            { value: "audience", label: "Audience" },
            { value: "health", label: "Health" },
            { value: "activity", label: "Activity" },
            {
              value: "logs",
              label: "Logs",
              badge: stats.errors.length ? (
                <span className="rounded-full bg-destructive px-1.5 text-[10px] leading-4 font-semibold text-white">{stats.errors.length}</span>
              ) : undefined,
            },
          ]}
        />

        {view === "overview" && (
        <>
        {/* KPI Cards */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
            <div className="flex items-center justify-between text-xs text-label-secondary">
              <span>Live Rooms</span>
              <Radio className="size-4 text-system-green" />
            </div>
            <div className="mt-2 text-2xl font-semibold tracking-tight">{stats.totals.liveRooms}</div>
            <div className="mt-1 text-[11px] text-label-secondary">
              {stats.totals.totalRooms} total · {stats.totals.upcomingRooms} scheduled
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
            <div className="flex items-center justify-between text-xs text-label-secondary">
              <span>Regions / Countries</span>
              <Globe className="size-4 text-primary" />
            </div>
            <div className="mt-2 text-2xl font-semibold tracking-tight">{countryCount}</div>
            <div className="mt-1 text-[11px] text-label-secondary">
              {stats.traffic.locations.length} city locations tracked
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
            <div className="flex items-center justify-between text-xs text-label-secondary">
              <span>Site Hits (24h)</span>
              <Activity className="size-4 text-system-orange" />
            </div>
            <div className="mt-2 text-2xl font-semibold tracking-tight">{stats.traffic.totalVisits}</div>
            <div className="mt-1 text-[11px] text-label-secondary">Across room & home requests</div>
          </div>
        </section>

        {/* World Traffic Map */}
        {stats.insights && <PeaksRow insights={stats.insights} />}

        <WorldTrafficMap locations={stats.traffic.locations} />
        <PlatformVoicePanel stats={stats} />
        </>
        )}

        {view === "history" && <HistoryPanel analytics={stats.analytics} />}
        {view === "reports" && <ReportsPanel password={password} reports={stats.reports} onChanged={() => void loadStats(password, true)} />}
        {view === "audience" &&
          (stats.insights ? <AudiencePanel insights={stats.insights} /> : <p className="text-sm text-label-secondary">Update the server to see this.</p>)}
        {view === "health" &&
          (stats.insights ? <HealthPanel insights={stats.insights} /> : <p className="text-sm text-label-secondary">Update the server to see this.</p>)}

        {/* Rooms Table */}
        {view === "rooms" && (
        <>
        <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold tracking-tight">All Rooms ({stats.rooms.length})</h2>
              <p className="text-xs text-label-secondary">Includes public, private, and scheduled rooms.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-label-secondary" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name or code…"
                  className="h-8 w-44 rounded-full border border-input bg-background pr-3 pl-8 text-xs outline-none focus:border-primary"
                />
              </div>
              <div className="flex items-center rounded-full bg-fill p-0.5 text-xs">
                {(["all", "live", "upcoming", "idle"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={cn(
                      "rounded-full px-2.5 py-1 capitalize transition-colors",
                      filter === tab ? "bg-card font-medium text-foreground shadow-xs" : "text-label-secondary hover:text-foreground",
                    )}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredRooms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-label-secondary">
              No rooms match this filter right now.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-label-secondary">
                    <th className="pb-2.5 font-medium">Room</th>
                    <th className="pb-2.5 font-medium">Code / ID</th>
                    <th className="pb-2.5 font-medium">Visibility</th>
                    <th className="pb-2.5 font-medium">People</th>
                    <th className="pb-2.5 font-medium">Status</th>
                    <th className="pb-2.5 font-medium">Now Playing</th>
                    <th className="pb-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filteredRooms.map((r) => {
                    const statusLabel = r.upcoming ? "Scheduled" : r.memberCount > 0 ? "Live" : "Idle";
                    return (
                      <tr key={r.id} className="hover:bg-fill/40">
                        <td className="py-2.5 pr-3 font-medium text-foreground">{r.name}</td>
                        <td className="py-2.5 pr-3">
                          <div className="inline-flex items-center gap-1.5">
                            <code className="rounded-md bg-fill px-1.5 py-0.5 font-mono text-[11px]">{r.id}</code>
                            <button
                              type="button"
                              onClick={() => void copyCode(r.id)}
                              title="Copy room code"
                              className="text-label-secondary hover:text-foreground"
                            >
                              {copiedId === r.id ? <Check className="size-3.5 text-system-green" /> : <Copy className="size-3.5" />}
                            </button>
                            <a
                              href={`/r/${r.id}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Open room"
                              className="text-label-secondary hover:text-foreground"
                            >
                              <ExternalLink className="size-3.5" />
                            </a>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                              r.visibility === "public"
                                ? "bg-primary/10 text-primary"
                                : "bg-fill text-label-secondary",
                            )}
                          >
                            {r.hasPassword && <Lock className="size-2.5" />}
                            {r.visibility}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-medium">{r.memberCount}</td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium",
                              statusLabel === "Live" && "bg-system-green/15 text-system-green",
                              statusLabel === "Scheduled" && "bg-system-orange/15 text-system-orange",
                              statusLabel === "Idle" && "bg-fill text-label-secondary",
                            )}
                          >
                            {statusLabel === "Live" && <span className="size-1.5 rounded-full bg-system-green" />}
                            {statusLabel}
                          </span>
                        </td>
                        <td className="max-w-[240px] truncate py-2.5 text-label-secondary">
                          {r.nowPlaying ? r.nowPlaying.title : "—"}
                        </td>
                        <td className="py-2.5 pl-2">
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              title="Inspect room (members, queue, chat)"
                              onClick={() => setInspectedRoomId(r.id)}
                            >
                              <Eye className="size-3.5" />
                            </Button>
                            <RoomActions password={password} room={r} onChanged={() => void loadStats(password, true)} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <ModerationPanel
          password={password}
          moderation={stats.moderation}
          onChanged={() => void loadStats(password, true)}
        />
        </>
        )}

        {/* Error Logs */}
        {view === "logs" && (
        <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className={cn("size-4", stats.errors.length > 0 ? "text-destructive" : "text-label-secondary")} />
              <h2 className="text-sm font-semibold tracking-tight">
                Errors & warnings ({stats.errors.length})
              </h2>
            </div>
            {stats.errors.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => void handleClearErrors()} disabled={clearingErrors}>
                <Trash2 className="size-3.5" />
                {clearingErrors ? "Clearing…" : "Clear"}
              </Button>
            )}
          </div>

          {stats.errors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-label-secondary">
              No errors or warnings recorded since the last restart.
            </div>
          ) : (
            <div className="scrollbar-thin flex max-h-[70vh] flex-col gap-2 overflow-y-auto pr-1">
              {stats.errors.map((err) => (
                <div
                  key={err.id}
                  className={cn(
                    "rounded-xl border p-3 text-xs",
                    err.level === "warn" ? "border-amber-500/25 bg-amber-500/5" : "border-destructive/20 bg-destructive/5",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <span
                        className={cn(
                          "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                          err.level === "warn" ? "bg-amber-500/15 text-amber-500" : "bg-destructive/15 text-destructive",
                        )}
                      >
                        {err.level === "warn" ? "Warning" : "Error"}
                      </span>
                      <span className="text-[13px] leading-snug font-medium text-foreground">{err.message}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-label-secondary">
                      {new Date(err.ts).toLocaleTimeString()}
                    </span>
                  </div>
                  {err.detail && (
                    <details className="mt-1.5">
                      <summary className="cursor-pointer text-[11px] text-label-secondary select-none">
                        Technical details ({err.source})
                      </summary>
                      <pre className="mt-1.5 overflow-x-auto rounded-lg bg-background/80 p-2 font-mono text-[11px] leading-relaxed text-label-secondary">
                        {err.detail}
                      </pre>
                    </details>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
        )}

        {/* Activity: every server event (joins, disconnects with reasons, restores, client reports) */}
        {view === "activity" && (
        <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="size-4 text-label-secondary" />
              <h2 className="text-sm font-semibold tracking-tight">Activity ({stats.events?.length ?? 0})</h2>
              {stats.memory && (
                <span className="text-xs text-label-secondary">
                  · {stats.memory.rssMb} MB memory
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                value={eventQuery}
                onChange={(e) => setEventQuery(e.target.value)}
                placeholder="Search: room code, word…"
                aria-label="Filter activity"
                className="h-8 w-48 rounded-full bg-fill px-3 text-xs outline-none"
              />
              <Button variant="outline" size="sm" onClick={() => setEventLevel((l) => (l === "all" ? "problems" : "all"))}>
                {eventLevel === "all" ? "All events" : "Problems only"}
              </Button>
            </div>
          </div>
          <div className="scrollbar-thin flex max-h-[70vh] flex-col overflow-y-auto pr-1">
            {(stats.events ?? [])
              .filter((e) => eventLevel === "all" || e.level !== "info")
              .filter((e) => !eventQuery || JSON.stringify(e).toLowerCase().includes(eventQuery.toLowerCase()))
              .map((e, i) => {
                const { ts, level, event, summary, ...rest } = e;
                const raw = Object.entries(rest)
                  .filter(([k, v]) => v !== undefined && v !== null && k !== "stack")
                  .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                  .join(" ");
                return (
                  <div
                    key={`${ts}-${i}`}
                    title={`${event}  ${raw}`}
                    className="flex gap-3 rounded-lg px-2 py-1.5 font-sans text-[12.5px] hover:bg-fill"
                  >
                    <span className="shrink-0 font-mono text-[11px] leading-5 text-label-secondary">
                      {new Date(ts).toLocaleTimeString()}
                    </span>
                    <span
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        level === "error" ? "bg-destructive" : level === "warn" ? "bg-amber-500" : "bg-label-secondary/40",
                      )}
                    />
                    <span className={cn("min-w-0", level === "info" ? "text-label-secondary" : "text-foreground")}>
                      {typeof summary === "string" ? summary : `${event} ${raw}`}
                    </span>
                  </div>
                );
              })}
            {!stats.events?.length && <div className="py-8 text-center text-label-secondary">No activity recorded yet.</div>}
          </div>
        </section>
        )}
      </div>
      <RoomInspectorDrawer
        password={password}
        roomId={inspectedRoomId}
        onClose={() => setInspectedRoomId(null)}
        onChanged={() => void loadStats(password, true)}
      />
    </main>
  );
}
