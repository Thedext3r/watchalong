"use client";

import { LIMITS, type RoomSettings, type SettingsPayload } from "@watchalong/shared";
import { Globe, KeyRound, Lock, Mic } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GroupedRow, GroupedSection } from "@/components/ui/grouped-list";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";

export function SettingsDialog({
  settings,
  onSave,
  open,
  onOpenChange,
}: {
  settings: RoomSettings;
  onSave: (p: SettingsPayload) => Promise<boolean>;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        {/* Remount the form each time it opens so it starts from the current settings. */}
        {open && <SettingsForm settings={settings} onSave={onSave} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SettingsForm({
  settings,
  onSave,
  onDone,
}: {
  settings: RoomSettings;
  onSave: (p: SettingsPayload) => Promise<boolean>;
  onDone: () => void;
}) {
  const [name, setName] = useState(settings.name);
  const [isPublic, setIsPublic] = useState(settings.visibility === "public");
  const [locked, setLocked] = useState(settings.controls === "staff");
  const [voice, setVoice] = useState(settings.voice);
  const [usePassword, setUsePassword] = useState(settings.hasPassword);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const p: SettingsPayload = {};
    if (name.trim() && name.trim() !== settings.name) p.name = name.trim();
    if ((settings.visibility === "public") !== isPublic) p.visibility = isPublic ? "public" : "private";
    if ((settings.controls === "staff") !== locked) p.controls = locked ? "staff" : "everyone";
    if (voice !== settings.voice) p.voice = voice;
    if (!usePassword && settings.hasPassword) p.password = null;
    if (usePassword && password) p.password = password;
    if (Object.keys(p).length === 0) return onDone();
    setSaving(true);
    const ok = await onSave(p);
    setSaving(false);
    if (ok) onDone();
  };

  return (
    <form onSubmit={save} className="grid gap-6">
      <DialogHeader className="items-center pt-2 text-center">
        <DialogTitle>Room Settings</DialogTitle>
        <DialogDescription>Only the host can change these.</DialogDescription>
      </DialogHeader>

      <Input value={name} maxLength={LIMITS.roomNameMax} onChange={(e) => setName(e.target.value)} aria-label="Room name" className="h-11" />

      <GroupedSection footer="When locked, only the host and moderators can play, pause, skip and add videos.">
        <GroupedRow
          icon={<Lock />}
          iconBg="#ff9500"
          title="Lock Controls"
          htmlFor="locked"
          trailing={<Switch id="locked" checked={locked} onCheckedChange={setLocked} />}
        />
      </GroupedSection>

      <GroupedSection footer="Listeners can raise a hand to ask to speak. Hosts and moderators can always talk.">
        <GroupedRow
          icon={<Mic />}
          iconBg="#34c759"
          title="Who Can Talk"
          trailing={
            <SegmentedControl
              aria-label="Who can talk"
              className="w-44"
              value={voice}
              onValueChange={setVoice}
              items={[
                { value: "everyone", label: "Everyone" },
                { value: "speakers", label: "Speakers" },
              ]}
            />
          }
        />
      </GroupedSection>

      <GroupedSection footer="Changing the password doesn't remove people who are already here.">
        <GroupedRow
          icon={<Globe />}
          iconBg="#0a84ff"
          title="Show in Live Now"
          htmlFor="public"
          trailing={<Switch id="public" checked={isPublic} onCheckedChange={setIsPublic} />}
        />
        <GroupedRow
          icon={<KeyRound />}
          iconBg="#8e8e93"
          title="Require Password"
          htmlFor="pw"
          trailing={<Switch id="pw" checked={usePassword} onCheckedChange={setUsePassword} />}
        />
        {usePassword && (
          <div className="px-4 py-2">
            <input
              type="password"
              value={password}
              maxLength={LIMITS.passwordMax}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={settings.hasPassword ? "New password (optional)" : "Password"}
              required={!settings.hasPassword}
              autoComplete="new-password"
              aria-label="Room password"
              className="h-8 w-full bg-transparent text-[15px] outline-none placeholder:text-label-secondary"
            />
          </div>
        )}
      </GroupedSection>

      <Button type="submit" size="lg" disabled={saving} className="w-full">
        {saving ? "Saving…" : "Done"}
      </Button>
    </form>
  );
}
