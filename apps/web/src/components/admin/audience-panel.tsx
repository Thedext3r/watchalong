"use client";

import { MonitorSmartphone, PlayCircle } from "lucide-react";
import type { AdminInsights } from "@/lib/api";
import { cn } from "@/lib/utils";

const PROVIDER: Record<string, string> = { youtube: "YouTube", twitch: "Twitch", kick: "Kick", drive: "Google Drive" };

/** Which devices people use, which ones have trouble, and what's being watched. */
export function AudiencePanel({ insights }: { insights: AdminInsights }) {
  const devices = insights.devices;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
        <div className="mb-1 flex items-center gap-2">
          <MonitorSmartphone className="size-4 text-primary" />
          <h2 className="text-sm font-semibold tracking-tight">Devices & browsers</h2>
        </div>
        <p className="mb-3 text-[11px] text-label-secondary">
          Since the last restart. <b>Drops</b>: lost connection mid-party. <b>Problems</b>: crashes, failed rejoins and player errors reported by the browser.
        </p>
        {devices.length === 0 ? (
          <p className="py-8 text-center text-xs text-label-secondary">No visitors yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-label-secondary">
                  <th className="pb-2 font-medium">Device</th>
                  <th className="pb-2 font-medium">Browser</th>
                  <th className="pb-2 text-right font-medium">Online</th>
                  <th className="pb-2 text-right font-medium">Visits</th>
                  <th className="pb-2 text-right font-medium">Drops</th>
                  <th className="pb-2 text-right font-medium">Problems</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 tabular-nums">
                {devices.map((d) => {
                  const rate = d.sessions ? (d.drops + d.problems) / d.sessions : 0;
                  return (
                    <tr key={`${d.device}|${d.browser}`}>
                      <td className="py-2 pr-2 font-medium">{d.device}</td>
                      <td className="py-2 pr-2 text-label-secondary">{d.browser}</td>
                      <td className="py-2 text-right">{d.online}</td>
                      <td className="py-2 text-right">{d.sessions}</td>
                      <td className={cn("py-2 text-right", d.drops > 0 && "text-system-orange")}>{d.drops}</td>
                      <td className={cn("py-2 text-right", d.problems > 0 && "text-destructive")}>
                        {d.problems}
                        {rate >= 0.25 && d.sessions >= 4 && <span className="ml-1 text-[10px]">⚠︎</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
        <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <PlayCircle className="size-4 text-primary" />
          <h2 className="text-sm font-semibold tracking-tight">Most watched</h2>
          <span className="text-[11px] text-label-secondary">since the last restart</span>
        </div>
        {insights.topVideos.length === 0 ? (
          <p className="py-8 text-center text-xs text-label-secondary">Nothing played yet.</p>
        ) : (
          <ol className="grid grid-cols-1 gap-1.5">
            {insights.topVideos.map((v, i) => (
              <li key={`${v.provider}:${v.videoId}`} className="flex items-center gap-3 rounded-xl bg-fill/60 px-3 py-2 text-xs">
                <span className="w-4 shrink-0 text-center font-semibold text-label-secondary tabular-nums">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{v.title}</p>
                  <p className="truncate text-[11px] text-label-secondary">
                    {PROVIDER[v.provider] ?? v.provider}
                    {v.author ? ` · ${v.author}` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right text-[11px] text-label-secondary tabular-nums">
                  <div>
                    <b className="text-foreground">{v.plays}</b> {v.plays === 1 ? "play" : "plays"} · {v.rooms} {v.rooms === 1 ? "room" : "rooms"}
                  </div>
                  <div>up to {v.peakViewers} watching</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
