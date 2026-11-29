"use client";

import { canSpeak, type Member, type VoiceMode } from "@watchalong/shared";
import { Hand, Headphones, Mic, MicOff, PhoneOff } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { VoiceApi } from "@/hooks/use-voice";
import { cn } from "@/lib/utils";
import { MemberAvatar } from "./member-avatar";
import { SpeakingBars, talkingLabel } from "./speaking-bars";

/** A compact, FaceTime-like voice card for the top of the sidebar. */
export function VoicePanel({ voice, members, voiceMode }: { voice: VoiceApi; members: Member[]; voiceMode: VoiceMode }) {
  const inVoice = members.filter((m) => m.inVoice);
  const round =
    "grid size-9 place-items-center rounded-full transition-[background-color,transform] duration-200 ease-apple active:scale-90 disabled:opacity-40";

  if (!voice.joined) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-fill/60 p-2.5 pl-3 dark:bg-fill">
        <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-system-green text-white">
          <Headphones className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-tight font-semibold">Voice</p>
          <p className="truncate text-[12px] text-label-secondary">
            {inVoice.length === 0 ? "No one's talking yet" : `${inVoice.length} in voice`}
            {voiceMode === "speakers" && " · Speakers only"}
          </p>
        </div>
        {inVoice.length > 0 && (
          <div className="hidden -space-x-1.5 sm:flex">
            {inVoice.slice(0, 3).map((m) => (
              <MemberAvatar key={m.id} name={m.name} color={m.color} size="sm" className="ring-2 ring-card" />
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={voice.join}
          disabled={voice.joining}
          className="h-8 shrink-0 rounded-full bg-system-green px-4 text-[13px] font-semibold text-white transition-transform duration-200 ease-apple active:scale-95 disabled:opacity-60"
        >
          {voice.joining ? "Joining…" : "Join"}
        </button>
      </div>
    );
  }

  // Spaces-style layout: people who can talk on a stage, everyone else below.
  const speakers = inVoice.filter((m) => canSpeak(m, voiceMode));
  const listeners = inVoice.filter((m) => !canSpeak(m, voiceMode));
  const talkers = inVoice.filter((m) => voice.speaking.has(m.id));
  const label = talkingLabel(talkers.map((m) => (m.id === voice.selfId ? "You" : m.name)));
  const nameOf = (m: Member) => (m.id === voice.selfId ? "You" : m.name);

  return (
    <div className="rounded-2xl bg-fill/60 p-3 dark:bg-fill">
      {/* Header: live dot, count, and who's talking right now */}
      <div className="flex items-center gap-2">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-system-green opacity-60" />
          <span className="relative inline-flex size-2 rounded-full bg-system-green" />
        </span>
        <p className="text-[13px] font-semibold">Voice</p>
        <p className="text-[12px] text-label-secondary">{inVoice.length} in the room</p>
      </div>
      <p
        aria-live="polite"
        className={cn(
          "mt-1 flex h-4 items-center gap-1.5 truncate text-[12px] font-medium",
          label ? "text-system-green" : "text-label-secondary",
        )}
      >
        {label ? (
          <>
            <SpeakingBars />
            <span className="truncate">{label}</span>
          </>
        ) : (
          "No one's talking right now"
        )}
      </p>

      {/* Speakers */}
      <div className="mt-3 grid max-h-64 grid-cols-4 gap-x-2 gap-y-3 overflow-y-auto px-1 pt-2.5 pb-1">
        {speakers.map((m) => (
          <Speaker key={m.id} m={m} name={nameOf(m)} talking={voice.speaking.has(m.id)} />
        ))}
        {speakers.length === 0 && (
          <p className="col-span-4 py-2 text-center text-[12px] text-label-secondary">No speakers yet</p>
        )}
      </div>

      {/* Listeners */}
      {listeners.length > 0 && (
        <div className="mt-3 border-t border-separator/60 pt-2.5">
          <p className="mb-2 text-[11px] font-semibold tracking-wide text-label-secondary uppercase">
            Listeners · {listeners.length}
          </p>
          <div className="scrollbar-none flex gap-2 overflow-x-auto pb-0.5">
            {listeners.map((m) => (
              <div key={m.id} className="flex w-11 shrink-0 flex-col items-center gap-1">
                <div className="relative">
                  <MemberAvatar name={m.name} color={m.color} className="size-9 text-xs" />
                  {m.handRaised && (
                    <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-system-orange text-white shadow-sm">
                      <Hand className="size-2.5" />
                    </span>
                  )}
                </div>
                <span className="w-full truncate text-center text-[10px] text-label-secondary">{nameOf(m)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="mt-3 flex items-center gap-2 border-t border-separator/60 pt-3">
        {voice.allowed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => voice.setMuted(!voice.micMuted)}
                aria-label={voice.micMuted ? "Unmute" : "Mute"}
                aria-pressed={!voice.micMuted}
                className={cn(
                  round,
                  "size-10",
                  voice.micMuted ? "bg-fill-strong text-foreground" : "bg-system-green text-white shadow-[0_0_14px_rgb(48_209_88/0.5)]",
                )}
              >
                {voice.micMuted ? <MicOff className="size-[18px]" /> : <Mic className="size-[18px]" />}
              </button>
            </TooltipTrigger>
            <TooltipContent>{voice.micMuted ? "Your mic is off. Tap to talk." : "Your mic is on. Tap to mute."}</TooltipContent>
          </Tooltip>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => voice.setHand(!voice.handRaised)}
                aria-pressed={voice.handRaised}
                aria-label={voice.handRaised ? "Lower hand" : "Request to speak"}
                className={cn(
                  "inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-[background-color,transform] duration-200 ease-apple active:scale-95",
                  voice.handRaised ? "bg-system-orange text-white" : "bg-fill-strong text-foreground",
                )}
              >
                <Hand className="size-4" /> {voice.handRaised ? "Requested" : "Request"}
              </button>
            </TooltipTrigger>
            <TooltipContent>You can listen. Ask the host to let you talk.</TooltipContent>
          </Tooltip>
        )}
        <p className="min-w-0 flex-1 truncate text-[12px] text-label-secondary">
          {voice.allowed ? (voice.micMuted ? "Mic off" : "You're live") : "Listening"}
        </p>
        <button
          type="button"
          onClick={voice.leave}
          aria-label="Leave voice"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-system-red/12 px-4 text-[13px] font-semibold text-system-red transition-[background-color,transform] duration-200 ease-apple hover:bg-system-red/20 active:scale-95"
        >
          <PhoneOff className="size-4" /> Leave
        </button>
      </div>
    </div>
  );
}

function roleLabel(m: Member): string {
  if (m.role === "host") return "Host";
  if (m.role === "mod") return "Mod";
  return "Speaker";
}

/** One speaker on the stage: a big avatar with a green ring while they talk, like X Spaces. */
function Speaker({ m, name, talking }: { m: Member; name: string; talking: boolean }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <div className="relative">
        <MemberAvatar
          name={m.name}
          color={m.color}
          className={cn(
            "size-12 text-sm ring-[3px] ring-offset-2 ring-offset-background transition-[box-shadow,transform] duration-150",
            talking ? "ring-system-green shadow-[0_0_14px_rgb(48_209_88/0.55)]" : "ring-transparent",
          )}
        />
        {talking ? (
          <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-system-green text-white shadow-sm">
            <SpeakingBars className="h-2.5 gap-px [&>span]:w-[2px]" />
          </span>
        ) : m.micMuted ? (
          <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-background text-label-secondary shadow-sm ring-1 ring-separator">
            <MicOff className="size-3" />
          </span>
        ) : null}
      </div>
      <span className={cn("mt-1 w-full truncate text-center text-[12px] leading-tight", talking ? "font-semibold text-system-green" : "font-medium")}>
        {name}
      </span>
      <span className="-mt-0.5 text-[10px] leading-tight text-label-secondary">{roleLabel(m)}</span>
    </div>
  );
}
