"use client";

import { LIMITS } from "@watchalong/shared";
import { Globe, KeyRound, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GroupedRow, GroupedSection } from "@/components/ui/grouped-list";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { saveRoomPassword } from "@/lib/identity";

export function CreateRoomDialog({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const pw = usePassword && password ? password : undefined;
      const id = await api.createRoom({
        name: name.trim() || "Watch Party",
        visibility: isPublic ? "public" : "private",
        password: pw,
      });
      if (pw) saveRoomPassword(id, pw);
      router.push(`/r/${id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[420px]">
        <form onSubmit={submit} className="grid gap-6">
          <DialogHeader className="items-center pt-2 text-center">
            <DialogTitle>New Room</DialogTitle>
            <DialogDescription>You&apos;ll be the host. Anyone with the link can join, no account needed.</DialogDescription>
          </DialogHeader>

          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIMITS.roomNameMax}
            placeholder="Room name, like Friday Movie Night"
            aria-label="Room name"
            className="h-11"
            autoFocus
          />

          <GroupedSection footer="Public rooms appear under Live Now on the home page.">
            <GroupedRow
              icon={<Globe />}
              iconBg="#0a84ff"
              title="Show in Live Now"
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
            {busy ? "Creating…" : "Create Room"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
