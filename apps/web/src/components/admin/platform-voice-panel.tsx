"use client";

import { Cpu, Database, HardDrive } from "lucide-react";
import type { AdminStats } from "@/lib/api";

export function PlatformVoicePanel({ stats }: { stats: AdminStats }) {
  const res = stats.resources;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Cpu className="size-4 text-primary" />
          <h2 className="text-sm font-semibold tracking-tight">Resources & Latency</h2>
        </div>
        <span className="text-xs text-label-secondary">{stats.durable ? "Durable" : "In-memory"}</span>
      </div>
      <div className="grid gap-3 text-xs sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl bg-fill/60 px-3 py-2.5">
          <span className="flex items-center gap-2 text-label-secondary">
            <Cpu className="size-3.5" /> Memory (RSS / Heap)
          </span>
          <span className="font-mono font-medium text-foreground tabular-nums">
            {res ? `${res.rssMb} MB / ${res.heapUsedMb} MB` : stats.memory ? `${stats.memory.rssMb} MB / ${stats.memory.heapMb} MB` : "—"}
          </span>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-fill/60 px-3 py-2.5">
          <span className="flex items-center gap-2 text-label-secondary">
            <HardDrive className="size-3.5" /> Active Drive Streams
          </span>
          <span className="font-mono font-medium text-foreground tabular-nums">{res?.activeDriveStreams ?? 0}</span>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-fill/60 px-3 py-2.5">
          <span className="flex items-center gap-2 text-label-secondary">
            <Database className="size-3.5" /> Upstash Redis Ping
          </span>
          <span className="font-mono font-medium text-foreground tabular-nums">
            {res?.redisLatencyMs !== null && res?.redisLatencyMs !== undefined ? `${res.redisLatencyMs} ms` : "N/A (memory)"}
          </span>
        </div>
      </div>
    </section>
  );
}
