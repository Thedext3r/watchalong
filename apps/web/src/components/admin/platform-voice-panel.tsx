"use client";

import { Cpu, Database, HardDrive, Mic, Tv } from "lucide-react";
import type { AdminStats } from "@/lib/api";

const PLATFORM_META = [
  { key: "youtube", label: "YouTube", barClass: "bg-[#ff3b30]" },
  { key: "gdrive", label: "Google Drive", barClass: "bg-[#1a73e8]" },
  { key: "twitch", label: "Twitch", barClass: "bg-[#9146ff]" },
  { key: "kick", label: "Kick", barClass: "bg-[#53fc18]" },
] as const;

export function PlatformVoicePanel({ stats }: { stats: AdminStats }) {
  const platforms = stats.breakdown?.platforms ?? { youtube: 0, gdrive: 0, twitch: 0, kick: 0 };
  const voice = stats.breakdown?.voice ?? { activeVoiceRooms: 0, totalVoiceParticipants: 0 };
  const res = stats.resources;
  const totalMedia = Math.max(1, platforms.youtube + platforms.gdrive + platforms.twitch + platforms.kick);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* Platform Breakdown */}
      <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tv className="size-4 text-primary" />
            <h2 className="text-sm font-semibold tracking-tight">Platforms in Use</h2>
          </div>
          <span className="text-xs text-label-secondary">Playing + Queued</span>
        </div>
        <div className="space-y-2.5">
          {PLATFORM_META.map(({ key, label, barClass }) => {
            const count = platforms[key];
            const pct = Math.round((count / totalMedia) * 100);
            return (
              <div key={key} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-foreground">{label}</span>
                  <span className="font-mono text-label-secondary tabular-nums">{count}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-fill">
                  <div className={`h-full rounded-full transition-all ${barClass}`} style={{ width: `${count === 0 ? 0 : Math.max(6, pct)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Voice Chat Stats */}
      <section className="flex flex-col justify-between rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mic className="size-4 text-system-green" />
            <h2 className="text-sm font-semibold tracking-tight">Voice Chat</h2>
          </div>
          <span className="rounded-full bg-fill px-2 py-0.5 text-[11px] font-medium text-label-secondary">WebRTC Mesh</span>
        </div>
        <div className="my-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-fill/60 p-3">
            <div className="text-[11px] text-label-secondary">Active Voice Rooms</div>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{voice.activeVoiceRooms}</div>
          </div>
          <div className="rounded-xl bg-fill/60 p-3">
            <div className="text-[11px] text-label-secondary">People in Voice</div>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{voice.totalVoiceParticipants}</div>
          </div>
        </div>
        <p className="text-[11px] text-label-secondary">Live audio participants across all active rooms.</p>
      </section>

      {/* Server Resources & Latency */}
      <section className="flex flex-col justify-between rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="size-4 text-primary" />
            <h2 className="text-sm font-semibold tracking-tight">Resources & Latency</h2>
          </div>
          <span className="text-xs text-label-secondary">{stats.durable ? "Durable" : "In-memory"}</span>
        </div>
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between rounded-xl bg-fill/60 px-3 py-2">
            <span className="flex items-center gap-2 text-label-secondary">
              <Cpu className="size-3.5" /> Memory (RSS / Heap)
            </span>
            <span className="font-mono font-medium text-foreground tabular-nums">
              {res ? `${res.rssMb} MB / ${res.heapUsedMb} MB` : stats.memory ? `${stats.memory.rssMb} MB / ${stats.memory.heapMb} MB` : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-fill/60 px-3 py-2">
            <span className="flex items-center gap-2 text-label-secondary">
              <HardDrive className="size-3.5" /> Active Drive Streams
            </span>
            <span className="font-mono font-medium text-foreground tabular-nums">{res?.activeDriveStreams ?? 0}</span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-fill/60 px-3 py-2">
            <span className="flex items-center gap-2 text-label-secondary">
              <Database className="size-3.5" /> Upstash Redis Ping
            </span>
            <span className="font-mono font-medium text-foreground tabular-nums">
              {res?.redisLatencyMs !== null && res?.redisLatencyMs !== undefined ? `${res.redisLatencyMs} ms` : "N/A (memory)"}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
