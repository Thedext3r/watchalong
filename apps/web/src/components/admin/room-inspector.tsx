"use client";

import { Ban, ListMusic, MessageSquare, Mic, RefreshCw, Trash2, UserX, Users, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, type AdminRoomDetail } from "@/lib/api";

export function RoomInspectorDrawer({
  password,
  roomId,
  onClose,
  onChanged,
}: {
  password: string;
  roomId: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<AdminRoomDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    try {
      const data = await api.inspectAdminRoom(password, roomId);
      setDetail(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load room details");
    } finally {
      setLoading(false);
    }
  }, [password, roomId]);

  useEffect(() => {
    if (roomId) void load();
    else setDetail(null);
  }, [roomId, load]);

  if (!roomId) return null;

  const handleKick = async (memberId: string, name: string) => {
    setBusy(true);
    try {
      await api.adminKick(password, roomId, memberId);
      toast.success(`Kicked ${name}`);
      await load();
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to kick member");
    } finally {
      setBusy(false);
    }
  };

  const handleClearQueue = async () => {
    setBusy(true);
    try {
      await api.clearAdminRoomQueue(password, roomId);
      toast.success("Queue cleared");
      await load();
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to clear queue");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-lg flex-col border-l border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold">{detail?.room.name ?? `Room #${roomId}`}</h3>
            <p className="font-mono text-[11px] text-label-secondary">{roomId}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button type="button" size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} />
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onClose} aria-label="Close inspector">
              <X className="size-4" />
            </Button>
          </div>
        </div>

        <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto p-4 text-xs">
          {/* Members */}
          <div>
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
              <Users className="size-3.5 text-primary" />
              Members ({detail?.members.length ?? 0})
            </div>
            {!detail?.members.length ? (
              <p className="rounded-xl border border-dashed border-border p-3 text-label-secondary">No members in room.</p>
            ) : (
              <div className="space-y-1.5">
                {detail.members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-xl bg-fill/60 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ backgroundColor: m.color }} />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-foreground">{m.name}</span>
                          <span className="rounded-full bg-background px-1.5 py-0.5 text-[10px] uppercase text-label-secondary">
                            {m.role}
                          </span>
                          {m.inVoice && <Mic className="size-3 text-system-green" />}
                          {!m.online && <span className="text-[10px] text-label-secondary">(offline)</span>}
                        </div>
                        {m.ip && <div className="font-mono text-[10px] text-label-secondary">{m.ip}</div>}
                      </div>
                    </div>
                    {m.role !== "host" && (
                      <div className="flex items-center gap-1">
                        {m.ip && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            title={`Ban IP ${m.ip} (1h)`}
                            disabled={busy}
                            onClick={() => {
                              setBusy(true);
                              void api
                                .banIp(password, m.ip!, `Banned from ${detail?.room.name ?? roomId} (${m.name})`, 60)
                                .then(() => api.adminKick(password, roomId, m.id).catch(() => {}))
                                .then(() => {
                                  toast.success(`Banned IP ${m.ip}`);
                                  return load();
                                })
                                .then(() => onChanged())
                                .catch((e) => toast.error(e instanceof Error ? e.message : "Failed to ban IP"))
                                .finally(() => setBusy(false));
                            }}
                          >
                            <Ban className="size-3.5 text-system-orange" />
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void handleKick(m.id, m.name)}
                        >
                          <UserX className="size-3.5 text-destructive" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Queue */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold text-foreground">
                <ListMusic className="size-3.5 text-primary" />
                Up Next Queue ({detail?.queue.length ?? 0})
              </span>
              {detail && detail.queue.length > 0 && (
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void handleClearQueue()}>
                  <Trash2 className="size-3" />
                  Clear Queue
                </Button>
              )}
            </div>
            {!detail?.queue.length ? (
              <p className="rounded-xl border border-dashed border-border p-3 text-label-secondary">Queue is empty.</p>
            ) : (
              <div className="space-y-1.5">
                {detail.queue.map((q) => (
                  <div key={q.qid} className="flex items-center justify-between rounded-xl bg-fill/60 px-3 py-2">
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-medium text-foreground">{q.title}</div>
                      <div className="text-[11px] text-label-secondary">Added by {q.addedByName}</div>
                    </div>
                    <span className="shrink-0 rounded-full bg-background px-2 py-0.5 font-mono text-[11px]">
                      {q.votes.length} votes
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Chat */}
          <div>
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
              <MessageSquare className="size-3.5 text-primary" />
              Recent Chat ({detail?.messages.length ?? 0})
            </div>
            {!detail?.messages.length ? (
              <p className="rounded-xl border border-dashed border-border p-3 text-label-secondary">No chat messages yet.</p>
            ) : (
              <div className="space-y-1.5">
                {detail.messages.map((msg) => (
                  <div key={msg.id} className="rounded-xl bg-fill/60 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{msg.name || "System"}</span>
                      <span className="font-mono text-[10px] text-label-secondary">
                        {new Date(msg.ts).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-label-secondary">{msg.deleted ? "[deleted]" : msg.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
