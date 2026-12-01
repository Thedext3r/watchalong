"use client";

import type { AdminMember } from "@/lib/api";
import { Megaphone, Users, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { api, type AdminRoomSummary } from "@/lib/api";
import { cn } from "@/lib/utils";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** "Message everyone": a banner in every live room, e.g. before a redeploy. */
export function BroadcastButton({ password }: { password: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const { rooms } = await api.adminBroadcast(password, text.trim());
      toast.success(`Sent to ${rooms} live ${rooms === 1 ? "room" : "rooms"}`);
      setText("");
      setOpen(false);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Megaphone className="size-3.5" />
          Message everyone
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Message everyone</DialogTitle>
          <DialogDescription>Shows as a pop-up and a chat line in every room with people in it.</DialogDescription>
        </DialogHeader>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          rows={3}
          placeholder="Server restarting in 2 minutes. You'll reconnect by yourself."
        />
        <div className="flex flex-wrap gap-1.5">
          {["Server restarting in 2 minutes. You'll reconnect by yourself.", "New update is live. Refresh the page if anything looks off."].map((t) => (
            <button key={t} type="button" onClick={() => setText(t)} className="rounded-full bg-fill px-2.5 py-1 text-[11px] text-label-secondary hover:text-foreground">
              {t}
            </button>
          ))}
        </div>
        <DialogFooter>
          <Button onClick={() => void send()} disabled={busy || !text.trim()}>
            {busy ? "Sending…" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Per-room admin actions: see who's in it and remove someone, or close the room. */
export function RoomActions({ password, room, onChanged }: { password: string; room: AdminRoomSummary; onChanged: () => void }) {
  const [confirmKick, setConfirmKick] = useState<string | null>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const members: AdminMember[] = room.members ?? [];

  const banMemberIp = async (m: AdminMember) => {
    if (!m.ip) return;
    setBusy(true);
    try {
      await api.banIp(password, m.ip, `Banned from ${room.name} (${m.name})`, 60);
      await api.adminKick(password, room.id, m.id).catch(() => {});
      toast.success(`Banned IP ${m.ip} for 1 hour`);
      setConfirmKick(null);
      onChanged();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const kick = async (m: AdminMember) => {
    setBusy(true);
    try {
      await api.adminKick(password, room.id, m.id);
      toast.success(`Removed ${m.name}`);
      setConfirmKick(null);
      onChanged();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const close = async () => {
    setBusy(true);
    try {
      await api.adminCloseRoom(password, room.id, reason.trim() || undefined);
      toast.success(`Closed "${room.name}"`);
      setCloseOpen(false);
      onChanged();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center justify-end gap-1.5">
      <Popover onOpenChange={() => setConfirmKick(null)}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" disabled={!members.length}>
            <Users className="size-3" /> {members.length}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 p-2">
          <p className="px-2 pt-1 pb-2 text-[11px] font-semibold tracking-wider text-label-secondary uppercase">In {room.name}</p>
          <div className="scrollbar-thin grid max-h-72 grid-cols-1 gap-0.5 overflow-y-auto">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-fill">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className={cn("size-1.5 shrink-0 rounded-full", m.online ? "bg-system-green" : "bg-label-secondary/40")} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{m.name}</span>
                      {m.role !== "viewer" && <span className="text-[10px] text-label-secondary capitalize">{m.role}</span>}
                    </div>
                    {m.ip && (
                      <button
                        type="button"
                        title="Click to copy IP"
                        onClick={() => {
                          void navigator.clipboard?.writeText(m.ip!);
                          toast.success(`Copied ${m.ip}`);
                        }}
                        className="font-mono text-[10px] text-label-secondary hover:text-foreground"
                      >
                        {m.ip}
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {m.ip && m.role !== "host" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void banMemberIp(m)}
                      className="rounded-full px-2 py-0.5 text-[11px] text-system-orange hover:bg-system-orange/10"
                    >
                      Ban IP
                    </button>
                  )}
                  {confirmKick === m.id ? (
                    <button type="button" disabled={busy} onClick={() => void kick(m)} className="rounded-full bg-destructive px-2 py-0.5 text-[11px] font-semibold text-white">
                      Confirm
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirmKick(m.id)} className="rounded-full px-2 py-0.5 text-[11px] text-destructive hover:bg-destructive/10">
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <p className="px-2 pt-2 text-[10px] text-label-secondary">Removed people can&apos;t rejoin this room.</p>
        </PopoverContent>
      </Popover>

      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 px-2 text-[11px] text-destructive hover:text-destructive">
            <XCircle className="size-3" /> Close
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close “{room.name}”?</DialogTitle>
            <DialogDescription>
              Everyone in it ({room.memberCount} online) is sent out with your message, and the link stops working. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} rows={2} placeholder="This room was closed by the Syncd team." />
          <DialogFooter>
            <Button variant="destructive" onClick={() => void close()} disabled={busy}>
              {busy ? "Closing…" : "Close room"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
