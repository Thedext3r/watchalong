"use client";

import { canModerateChat, canSpeak, type Member, type VoiceMode } from "@watchalong/shared";
import {
  Check,
  Crown,
  Ellipsis,
  Hand,
  Headphones,
  MessageSquareOff,
  MessageSquareText,
  Mic,
  MicOff,
  Shield,
  ShieldOff,
  UserMinus,
} from "lucide-react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GroupedSection } from "@/components/ui/grouped-list";
import { cn } from "@/lib/utils";
import { MemberAvatar } from "./member-avatar";
import { SpeakingBars } from "./speaking-bars";

interface Props {
  members: Member[];
  self: Member;
  voiceMode: VoiceMode;
  speaking: Set<string>;
  onKick: (id: string) => void;
  onRole: (id: string, role: "mod" | "viewer") => void;
  onTransfer: (id: string) => void;
  onGrant: (id: string, g: { chatMod?: boolean; speaker?: boolean }) => void;
  onChatMute: (id: string, muted: boolean) => void;
}

type Confirm = { kind: "kick" | "transfer"; member: Member } | null;

/** Rank used for "can act on" checks: host > mod > chat moderator > viewer. */
const rank = (m: Member) => (m.role === "host" ? 3 : m.role === "mod" ? 2 : m.chatMod ? 1 : 0);

function RoleBadges({ m }: { m: Member }) {
  const badges: { label: string; className: string; icon: React.ReactNode }[] = [];
  if (m.role === "host") badges.push({ label: "Host", className: "bg-system-orange/15 text-system-orange", icon: <Crown /> });
  if (m.role === "mod") badges.push({ label: "Moderator", className: "bg-link/12 text-link", icon: <Shield /> });
  if (m.chatMod) badges.push({ label: "Chat Mod", className: "bg-[#af52de]/14 text-[#af52de]", icon: <MessageSquareText /> });
  if (m.speaker) badges.push({ label: "Speaker", className: "bg-system-green/15 text-system-green", icon: <Mic /> });
  if (m.chatMuted) badges.push({ label: "Muted in Chat", className: "bg-system-red/12 text-system-red", icon: <MessageSquareOff /> });
  if (!badges.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {badges.map((b) => (
        <span
          key={b.label}
          className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-semibold [&_svg]:size-2.5", b.className)}
        >
          {b.icon}
          {b.label}
        </span>
      ))}
    </div>
  );
}

export function PeoplePanel({ members, self, voiceMode, speaking, onKick, onRole, onTransfer, onGrant, onChatMute }: Props) {
  const [confirm, setConfirm] = useState<Confirm>(null);
  const online = members.filter((m) => m.online);
  const away = members.filter((m) => !m.online);
  const hands = members.filter((m) => m.handRaised);
  const isHost = self.role === "host";
  const isMod = self.role === "mod";

  /** Which menu actions the current user may take on someone. */
  const abilities = (m: Member) => {
    const other = m.id !== self.id;
    return {
      roles: other && isHost && m.role !== "host",
      speaker: other && (isHost || (isMod && m.role === "viewer")) && m.role !== "host",
      chatMute: other && canModerateChat(self) && rank(m) < rank(self),
      kick: other && m.role !== "host" && (isHost || (isMod && m.role === "viewer")),
    };
  };

  const row = (m: Member) => {
    const a = abilities(m);
    const any = a.roles || a.speaker || a.chatMute || a.kick;
    const talking = speaking.has(m.id);
    return (
      <div key={m.id} className="flex min-h-12 items-center gap-3 px-3 py-2">
        <MemberAvatar
          name={m.name}
          color={m.color}
          online={m.online}
          className={cn("ring-2 ring-offset-1 ring-offset-card transition-[box-shadow]", talking ? "ring-system-green shadow-[0_0_12px_rgb(48_209_88/0.6)]" : "ring-transparent")}
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-[15px] leading-tight">
            <span className={cn("truncate", talking && "font-semibold text-system-green")}>{m.name}</span>
            {talking && <SpeakingBars className="shrink-0 text-system-green" />}
            {m.id === self.id && <span className="text-label-secondary">(You)</span>}
          </p>
          {!m.online ? <p className="mt-0.5 text-[12px] text-label-secondary">Reconnecting…</p> : <RoleBadges m={m} />}
        </div>
        {m.inVoice && (
          <span className="text-label-secondary" title={m.micMuted ? "In voice, muted" : "In voice"}>
            {m.handRaised ? (
              <Hand className="size-4 text-system-orange" />
            ) : m.micMuted || !canSpeak(m, voiceMode) ? (
              <MicOff className="size-4" />
            ) : (
              <Headphones className={cn("size-4", talking && "text-system-green")} />
            )}
          </span>
        )}
        {any && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-xs" variant="secondary" aria-label={`Manage ${m.name}`}>
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="truncate text-xs text-label-secondary">{m.name}</DropdownMenuLabel>
              {a.roles && (
                <>
                  <DropdownMenuItem onSelect={() => onRole(m.id, m.role === "mod" ? "viewer" : "mod")}>
                    {m.role === "mod" ? <ShieldOff /> : <Shield />} {m.role === "mod" ? "Remove Moderator" : "Make Moderator"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onGrant(m.id, { chatMod: !m.chatMod })}>
                    <MessageSquareText /> Chat Moderator
                    {m.chatMod && <Check className="ml-auto" />}
                  </DropdownMenuItem>
                </>
              )}
              {a.speaker && (
                <DropdownMenuItem onSelect={() => onGrant(m.id, { speaker: !m.speaker })}>
                  <Mic /> Speaker
                  {m.speaker && <Check className="ml-auto" />}
                </DropdownMenuItem>
              )}
              {a.chatMute && (
                <DropdownMenuItem onSelect={() => onChatMute(m.id, !m.chatMuted)}>
                  <MessageSquareOff /> {m.chatMuted ? "Unmute in Chat" : "Mute in Chat"}
                </DropdownMenuItem>
              )}
              {a.roles && (
                <DropdownMenuItem onSelect={() => setConfirm({ kind: "transfer", member: m })}>
                  <Crown /> Make Host…
                </DropdownMenuItem>
              )}
              {a.kick && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setConfirm({ kind: "kick", member: m })}>
                    <UserMinus /> Remove from Room…
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    );
  };

  return (
    <div className="scrollbar-thin min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-4">
      {hands.length > 0 && (isHost || isMod) && (
        <GroupedSection header={`Raised Hands · ${hands.length}`} footer="Let them speak to give them the Speaker role.">
          {hands.map((m) => (
            <div key={m.id} className="flex min-h-12 items-center gap-3 px-3 py-2">
              <MemberAvatar name={m.name} color={m.color} />
              <p className="min-w-0 flex-1 truncate text-[15px]">{m.name}</p>
              <Button size="xs" variant="tinted" onClick={() => onGrant(m.id, { speaker: true })}>
                Let Speak
              </Button>
            </div>
          ))}
        </GroupedSection>
      )}
      <GroupedSection header={`Watching · ${online.length}`}>{online.map(row)}</GroupedSection>
      {away.length > 0 && <GroupedSection header={`Away · ${away.length}`}>{away.map(row)}</GroupedSection>}
      <p className="px-4 text-[12px] leading-relaxed text-label-secondary">
        Moderators can control playback and remove people. Chat moderators can delete messages and mute people in chat.
        Speakers can talk in voice when it&apos;s set to speakers only.
      </p>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "kick" ? `Remove ${confirm.member.name}?` : `Make ${confirm?.member.name} the host?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "kick"
                ? "They'll be removed and won't be able to rejoin this room."
                : "They'll get full control of the room, and you'll become a moderator."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={confirm?.kind === "kick" ? "destructive" : "default"}
              onClick={() => {
                if (!confirm) return;
                if (confirm.kind === "kick") onKick(confirm.member.id);
                else onTransfer(confirm.member.id);
                setConfirm(null);
              }}
            >
              {confirm?.kind === "kick" ? "Remove" : "Make Host"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
