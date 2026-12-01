"use client";

import { Ban, CheckCircle2, Flag, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, type AdminUserReport } from "@/lib/api";
import { cn } from "@/lib/utils";

export function ReportsPanel({
  password,
  reports,
  onChanged,
}: {
  password: string;
  reports?: AdminUserReport[];
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);

  if (!reports) {
    return <p className="text-sm text-label-secondary">Update the server to see user reports.</p>;
  }

  const resolve = async (id: string) => {
    setBusy(true);
    try {
      await api.resolveAdminReport(password, id);
      toast.success("Marked as resolved");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to resolve report");
    } finally {
      setBusy(false);
    }
  };

  const clearAll = async () => {
    setBusy(true);
    try {
      await api.clearAdminReports(password);
      toast.success("Cleared all reports");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to clear reports");
    } finally {
      setBusy(false);
    }
  };

  const banIp = async (r: AdminUserReport) => {
    setBusy(true);
    try {
      await api.banIp(password, r.ip, `Abusive report from ${r.reporterName}`, 60);
      toast.success(`Banned IP ${r.ip} for 1 hour`);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to ban IP");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flag className="size-4 text-system-orange" />
          <div>
            <h2 className="text-sm font-semibold tracking-tight">User Reports ({reports.length})</h2>
            <p className="text-xs text-label-secondary">Issues and errors submitted by users inside rooms.</p>
          </div>
        </div>
        {reports.length > 0 && (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void clearAll()}>
            <Trash2 className="size-3.5" />
            Clear All
          </Button>
        )}
      </div>

      {reports.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-label-secondary">
          No user reports submitted yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {reports.map((r) => (
            <div
              key={r.id}
              className={cn(
                "rounded-xl border p-3 text-xs",
                r.resolved ? "border-border/70 bg-fill/20 opacity-70" : "border-system-orange/30 bg-system-orange/5",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground">{r.reporterName}</span>
                  <span className="text-label-secondary">in</span>
                  <span className="font-medium text-foreground">{r.roomName}</span>
                  <code className="rounded bg-fill px-1.5 py-0.5 font-mono text-[11px]">{r.roomId}</code>
                  {r.ip && (
                    <button
                      type="button"
                      title="Click to copy IP"
                      onClick={() => {
                        void navigator.clipboard?.writeText(r.ip);
                        toast.success(`Copied ${r.ip}`);
                      }}
                      className="rounded bg-fill px-1.5 py-0.5 font-mono text-[10px] text-label-secondary hover:text-foreground"
                    >
                      {r.ip}
                    </button>
                  )}
                  {r.resolved && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-system-green/15 px-2 py-0.5 text-[10px] font-medium text-system-green">
                      <CheckCircle2 className="size-3" /> Resolved
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] text-label-secondary">
                    {new Date(r.ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </span>
                  {r.ip && (
                    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void banIp(r)} title="Ban IP (1h)">
                      <Ban className="size-3.5 text-system-orange" />
                    </Button>
                  )}
                  {!r.resolved && (
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void resolve(r.id)}>
                      <CheckCircle2 className="size-3.5" />
                      Resolve
                    </Button>
                  )}
                </div>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-foreground">{r.message}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
