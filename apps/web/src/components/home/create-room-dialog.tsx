"use client";

import { LIMITS } from "@watchalong/shared";
import { parseMediaUrl } from "@watchalong/shared";
import { CalendarClock, Globe, KeyRound, Link2, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GroupedRow, GroupedSection } from "@/components/ui/grouped-list";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { saveRoomPassword } from "@/lib/identity";

/** <input type="datetime-local"> wants local time as YYYY-MM-DDTHH:mm. */
function toLocalInput(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Next quarter hour at least 30 minutes away. */
function defaultStart() {
  const q = 15 * 60_000;
  return Math.ceil((Date.now() + 30 * 60_000) / q) * q;
}

export function CreateRoomDialog({ children, scheduled = false }: { children: React.ReactNode; scheduled?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");
  const [schedule, setSchedule] = useState(scheduled);
  const [startAt, setStartAt] = useState("");
  /** Earliest pickable time, captured when the sheet opens. */
  const [minStart, setMinStart] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const pw = usePassword && password ? password : undefined;
      let scheduledAt: number | undefined;
      if (schedule) {
        scheduledAt = new Date(startAt).getTime();
        if (!Number.isFinite(scheduledAt) || scheduledAt < Date.now() + 60_000) {
          setError("Pick a start time at least a minute from now.");
          setBusy(false);
          return;
        }
      }
      const id = await api.createRoom({
        name: name.trim() || "Watch Party",
        visibility: isPublic ? "public" : "private",
        password: pw,
        scheduledAt,
        videoUrl: schedule && videoUrl.trim() ? videoUrl.trim() : undefined,
      });
      if (pw) saveRoomPassword(id, pw);
      router.push(`/r/${id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setSchedule(scheduled);
          setStartAt(toLocalInput(defaultStart()));
          setMinStart(toLocalInput(Date.now() + 2 * 60_000));
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[420px]">
        <form onSubmit={submit} className="grid gap-6">
          <DialogHeader className="items-center pt-2 text-center">
            <DialogTitle>{schedule ? "Schedule a Watch Party" : "New Watch Party"}</DialogTitle>
            <DialogDescription>
              {schedule
                ? "Pick a time. Share the link now and people can wait in the lobby until it goes live."
                : "You'll be the host. Anyone with the link can join, no account needed."}
            </DialogDescription>
          </DialogHeader>

          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIMITS.roomNameMax}
            placeholder="Name it, like Grand Finals Watch Party"
            aria-label="Room name"
            className="h-11"
            autoFocus
          />

          <GroupedSection>
            <GroupedRow
              icon={<CalendarClock />}
              iconBg="#ff2d55"
              title="Schedule for Later"
              htmlFor="new-schedule"
              trailing={<Switch id="new-schedule" checked={schedule} onCheckedChange={setSchedule} />}
            />
            {schedule && (
              <>
                <div className="flex items-center gap-3 px-4 py-2">
                  <label htmlFor="new-start" className="text-[15px]">
                    Starts
                  </label>
                  <input
                    id="new-start"
                    type="datetime-local"
                    value={startAt}
                    min={minStart}
                    onChange={(e) => setStartAt(e.target.value)}
                    required
                    className="ml-auto rounded-lg bg-fill-strong px-2 py-1 text-[15px] text-link outline-none [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
                <div className="flex items-center gap-2 px-4 py-2">
                  <Link2 className="size-4 shrink-0 text-label-secondary" />
                  <input
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="Video or stream to start with (optional)"
                    aria-label="Video or stream link to start with"
                    aria-invalid={!!videoUrl.trim() && !parseMediaUrl(videoUrl)}
                    className="h-8 w-full bg-transparent text-[15px] outline-none placeholder:text-label-secondary aria-invalid:text-destructive"
                  />
                </div>
              </>
            )}
          </GroupedSection>

          <GroupedSection footer="Public parties appear on the home page, under Live Now or Upcoming.">
            <GroupedRow
              icon={<Globe />}
              iconBg="#0a84ff"
              title="List Publicly"
              htmlFor="new-public"
              trailing={<Switch id="new-public" checked={isPublic} onCheckedChange={setIsPublic} disabled={usePassword} />}
            />
            <GroupedRow
              icon={usePassword ? <KeyRound /> : <Lock />}
              iconBg="#8e8e93"
              title="Require Password"
              htmlFor="new-pw"
              trailing={
                <Switch
                  id="new-pw"
                  checked={usePassword}
                  onCheckedChange={(v) => {
                    setUsePassword(v);
                    if (v) setIsPublic(false);
                  }}
                />
              }
            />
            {usePassword && (
              <div className="px-4 py-2">
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={LIMITS.passwordMax}
                  placeholder="Password"
                  autoComplete="new-password"
                  required
                  autoFocus
                  aria-label="Room password"
                  className="h-8 w-full bg-transparent text-[15px] outline-none placeholder:text-label-secondary"
                />
              </div>
            )}
          </GroupedSection>

          {error && <p className="-mt-2 text-center text-sm text-destructive">{error}</p>}
          <Button type="submit" size="lg" disabled={busy} className="w-full">
            {busy ? "Creating…" : schedule ? "Schedule Party" : "Start Watch Party"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
