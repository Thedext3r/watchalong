"use client";

import { Ban, ShieldAlert, Trash2, Wrench } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, type AdminStats } from "@/lib/api";
import { cn } from "@/lib/utils";

export function ModerationPanel({
  password,
  moderation,
  onChanged,
}: {
  password: string;
  moderation?: AdminStats["moderation"];
  onChanged: () => void;
}) {
  const [ip, setIp] = useState("");
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState<string>("60");
  const [busy, setBusy] = useState(false);

  const maintenance = moderation?.maintenanceMode ?? false;
  const bans = moderation?.bannedIps ?? [];

  const toggleMaintenance = async () => {
    setBusy(true);
    try {
      await api.setMaintenanceMode(password, !maintenance);
      toast.success(!maintenance ? "Maintenance mode enabled" : "Maintenance mode disabled");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to toggle maintenance mode");
    } finally {
      setBusy(false);
    }
  };

  const handleBan = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIp = ip.trim();
    if (!cleanIp || busy) return;
    setBusy(true);
    try {
      const mins = duration === "perm" ? null : Number(duration);
      await api.banIp(password, cleanIp, reason.trim() || undefined, mins);
      toast.success(`Banned ${cleanIp}`);
      setIp("");
      setReason("");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to ban IP");
    } finally {
      setBusy(false);
    }
  };

  const handleUnban = async (targetIp: string) => {
    setBusy(true);
    try {
      await api.unbanIp(password, targetIp);
      toast.success(`Unbanned ${targetIp}`);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to unban IP");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-4 text-system-orange" />
          <div>
            <h2 className="text-sm font-semibold tracking-tight">Moderation & Controls</h2>
            <p className="text-xs text-label-secondary">Pause new room creation or block abusive IPs.</p>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          variant={maintenance ? "destructive" : "outline"}
          disabled={busy}
          onClick={() => void toggleMaintenance()}
        >
          <Wrench className="size-3.5" />
          {maintenance ? "Maintenance ON (Click to disable)" : "Enable Maintenance Mode"}
        </Button>
      </div>

      <form onSubmit={handleBan} className="flex flex-wrap items-center gap-2">
        <input
          value={ip}
          onChange={(e) => setIp(e.target.value)}
          placeholder="IP address (e.g. 1.2.3.4)"
          className="h-9 min-w-[180px] flex-1 rounded-xl border border-input bg-background px-3 text-xs outline-none focus:border-primary"
        />
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (optional)"
          className="h-9 min-w-[180px] flex-1 rounded-xl border border-input bg-background px-3 text-xs outline-none focus:border-primary"
        />
        <select
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
          className="h-9 rounded-xl border border-input bg-background px-2.5 text-xs outline-none focus:border-primary"
        >
          <option value="15">15 min</option>
          <option value="60">1 hour</option>
          <option value="1440">24 hours</option>
          <option value="perm">Permanent</option>
        </select>
        <Button type="submit" size="sm" disabled={busy || !ip.trim()}>
          <Ban className="size-3.5" />
          Ban IP
        </Button>
      </form>

      {bans.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {bans.map((b) => (
            <div
              key={b.ip}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px]">{b.ip}</code>
                <span className="font-medium text-foreground">{b.reason}</span>
                <span className={cn("text-[11px] text-label-secondary")}>
                  {b.expiresAt ? `Expires ${new Date(b.expiresAt).toLocaleTimeString()}` : "Permanent"}
                </span>
              </div>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void handleUnban(b.ip)}>
                <Trash2 className="size-3.5" />
                Unban
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
