"use client";

import { canSpeak, type Member, type VoiceMode } from "@watchalong/shared";
import { Hand, Headphones, Mic, MicOff, PhoneOff } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { VoiceApi } from "@/hooks/use-voice";
import { cn } from "@/lib/utils";
import { MemberAvatar } from "./member-avatar";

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

  return (
    <div className="rounded-2xl bg-fill/60 p-3 dark:bg-fill">
      {/* Padding leaves room for the speaking ring, which extends ~5px past each avatar. */}
      <div className="scrollbar-none -m-1.5 flex gap-3 overflow-x-auto p-1.5 pb-2.5">
        {inVoice.map((m) => {
          const talking = voice.speaking.has(m.id);
          const mayTalk = canSpeak(m, voiceMode);
          return (
            <div key={m.id} className="flex w-12 shrink-0 flex-col items-center gap-1">
              <div className="relative">
                <MemberAvatar
                  name={m.name}
                  color={m.color}
                  size="lg"
                  className={cn(
                    "size-11 text-sm ring-[2.5px] ring-offset-2 ring-offset-card transition-[box-shadow] duration-150",
                    talking ? "ring-system-green" : "ring-transparent",
                  )}
                />
                {(m.micMuted || !mayTalk) && !m.handRaised && (
                  <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-card text-label-secondary shadow-sm">
                    <MicOff className="size-3" />
                  </span>
                )}
                {m.handRaised && (
                  <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-system-orange text-white shadow-sm">
                    <Hand className="size-3" />
                  </span>
                )}
              </div>
              <span className="w-full truncate text-center text-[11px] text-label-secondary">{m.name}</span>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-center gap-3">
        {voice.allowed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => voice.setMuted(!voice.micMuted)}
                aria-label={voice.micMuted ? "Unmute" : "Mute"}
                aria-pressed={!voice.micMuted}
                className={cn(round, voice.micMuted ? "bg-white text-black shadow-sm" : "bg-fill-strong text-foreground")}
              >
                {voice.micMuted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
              </button>
            </TooltipTrigger>
            <TooltipContent>{voice.micMuted ? "Unmute" : "Mute"}</TooltipContent>
          </Tooltip>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => voice.setHand(!voice.handRaised)}
                aria-pressed={voice.handRaised}
                aria-label={voice.handRaised ? "Lower hand" : "Raise hand to speak"}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-[background-color,transform] duration-200 ease-apple active:scale-95",
                  voice.handRaised ? "bg-system-orange text-white" : "bg-fill-strong text-foreground",
                )}
              >
                <Hand className="size-4" /> {voice.handRaised ? "Hand Raised" : "Ask to Speak"}
              </button>
            </TooltipTrigger>
            <TooltipContent>You can listen. Raise your hand to ask the host to let you talk.</TooltipContent>
          </Tooltip>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={voice.leave} aria-label="Leave voice" className={cn(round, "bg-system-red text-white")}>
              <PhoneOff className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent>Leave voice</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
