"use client";

import { Power, RotateCcw, TriangleAlert, TrendingUp } from "lucide-react";
import { useState } from "react";
import type { AdminHealthSample, AdminInsights } from "@/lib/api";
import { cn } from "@/lib/utils";

const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const dateTime = (t: number) => new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Peak viewers: today and since the server last started. */
export function PeaksRow({ insights }: { insights: AdminInsights }) {
  const tiles = [
    { label: "Peak today", p: insights.peaks.today },
    { label: "Peak since restart", p: insights.peaks.sinceStart },
  ];
  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {tiles.map(({ label, p }) => (
        <div key={label} className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
          <div className="flex items-center justify-between text-xs text-label-secondary">
            {label}
            <TrendingUp className="size-4" />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {p.inRooms} <span className="text-sm font-normal text-label-secondary">in rooms at once</span>
          </div>
          <div className="mt-1 text-[11px] text-label-secondary">
            {p.sockets} connections at most{p.at ? ` · ${time(p.at)}` : ""}
          </div>
        </div>
      ))}
    </section>
  );
}

/** One measure over time: thin line, light area, hover crosshair with the exact value. */
function LineChart({ title, unit, data, pick, note }: { title: string; unit: string; data: AdminHealthSample[]; pick: (s: AdminHealthSample) => number; note?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600, H = 140, PAD = 4;
  const values = data.map(pick);
  const max = Math.max(1, ...values) * 1.15;
  const x = (i: number) => (data.length < 2 ? W / 2 : PAD + (i / (data.length - 1)) * (W - PAD * 2));
  const y = (v: number) => H - PAD - (v / max) * (H - PAD * 2);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = values.length ? `${line} L${x(values.length - 1)},${H} L${x(0)},${H} Z` : "";
  const latest = values.at(-1);
  const h = hover !== null ? data[hover] : null;

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
      <div className="mb-2 flex min-w-0 items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
        <span className="text-xs text-label-secondary tabular-nums">
          {h ? `${pick(h)} ${unit} · ${time(h.t)}` : latest !== undefined ? `now ${latest} ${unit}` : ""}
        </span>
      </div>
      {data.length === 0 ? (
        <p className="py-10 text-center text-xs text-label-secondary">Collecting… the first point appears a minute after the server starts.</p>
      ) : (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-32 w-full touch-none"
          role="img"
          aria-label={`${title}, last ${data.length} minutes, now ${latest} ${unit}`}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.round(((e.clientX - r.left) / r.width) * (data.length - 1));
            setHover(Math.max(0, Math.min(data.length - 1, i)));
          }}
          onPointerLeave={() => setHover(null)}
        >
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} stroke="currentColor" className="text-separator" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <path d={area} className="fill-link/10" />
          <path d={line} fill="none" className="stroke-link" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          {hover !== null && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="currentColor" className="text-label-secondary" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <circle cx={x(hover)} cy={y(values[hover])} r={4} className="fill-link stroke-card" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            </>
          )}
        </svg>
      )}
      <div className="mt-1 flex justify-between gap-2 text-[10px] text-label-secondary tabular-nums [&>span]:min-w-0 [&>span]:truncate">
        <span>{data[0] ? time(data[0].t) : ""}</span>
        {note && <span>{note}</span>}
        <span>{data.at(-1) ? time(data.at(-1)!.t) : ""}</span>
      </div>
    </div>
  );
}

const RESTART_TEXT = { start: "Server started", stop: "Server stopped (redeploy or restart)", crash: "Server crashed" } as const;

export function HealthPanel({ insights }: { insights: AdminInsights }) {
  const h = insights.health;
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <LineChart title="People in rooms" unit="people" data={h} pick={(s) => s.inRooms} />
        <LineChart title="Memory" unit="MB" data={h} pick={(s) => s.rssMb} note="Free plan limit: 512 MB" />
        <LineChart title="Slowest response" unit="ms" data={h} pick={(s) => s.lagMaxMs} note="Over 1000 ms feels laggy" />
      </div>
      <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight">Restart history</h2>
          {!insights.restartsSaved && <span className="text-[11px] text-label-secondary">Only since the last restart. Set up Upstash to keep history.</span>}
        </div>
        {insights.restarts.length === 0 ? (
          <p className="py-6 text-center text-xs text-label-secondary">Nothing yet.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-1">
            {insights.restarts.map((r, i) => {
              const Icon = r.kind === "crash" ? TriangleAlert : r.kind === "stop" ? Power : RotateCcw;
              return (
                <li key={`${r.at}-${i}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-xs hover:bg-fill">
                  <Icon className={cn("size-3.5 shrink-0", r.kind === "crash" ? "text-destructive" : "text-label-secondary")} />
                  <span className="w-28 shrink-0 font-mono text-[11px] text-label-secondary">{dateTime(r.at)}</span>
                  <span className={cn("shrink-0", r.kind === "crash" && "text-destructive")}>{RESTART_TEXT[r.kind]}</span>
                  {r.detail && <span className="min-w-0 truncate text-label-secondary">· {r.detail}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
