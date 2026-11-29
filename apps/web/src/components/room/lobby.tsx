"use client";

import type { Schedule } from "@watchalong/shared";
import { Play } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { startLabel } from "@/lib/calendar";
import { CalendarMenu } from "./calendar-menu";

function Digit({ value }: { value: string }) {
  return (
    <span className="relative inline-block w-[0.62em] overflow-hidden text-center">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: "-60%", opacity: 0, filter: "blur(6px)" }}
          animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
          exit={{ y: "60%", opacity: 0, filter: "blur(6px)" }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className="inline-block"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function Unit({ n, label }: { n: number; label: string }) {
  const s = String(n).padStart(2, "0");
  return (
    <div className="flex flex-col items-center">
      <div className="text-display font-mono text-5xl tabular-nums sm:text-7xl">
        {s.split("").map((c, i) => (
          <Digit key={i} value={c} />
        ))}
      </div>
      <span className="mt-1 text-[11px] font-semibold tracking-widest text-white/60 uppercase">{label}</span>
    </div>
  );
}

/** Shown in place of the player until a scheduled party starts. */
export function Lobby({
  schedule,
  roomName,
  roomUrl,
  waiting,
  isHost,
  onStart,
}: {
  schedule: Schedule;
  roomName: string;
  roomUrl: string;
  waiting: number;
  isHost: boolean;
  onStart: () => Promise<boolean>;
}) {
  const now = useNow(1000);
  const [starting, setStarting] = useState(false);
  const left = Math.max(0, Math.floor((schedule.at - (now || schedule.at)) / 1000));
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  const thumb = schedule.video?.thumbnail;

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black text-white shadow-apple-lg">
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-2xl" />
      ) : (
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_30%,#5e5ce6_0%,transparent_45%),radial-gradient(circle_at_80%_70%,#ff375f_0%,transparent_45%),radial-gradient(circle_at_60%_10%,#ff9f0a_0%,transparent_35%)] opacity-70" />
      )}
      <div className="absolute inset-0 bg-black/40" />

      <div className="relative flex size-full flex-col items-center justify-center gap-5 p-6 text-center">
        <div>
          <p className="text-[11px] font-semibold tracking-widest text-white/70 uppercase">Watch party starts {startLabel(schedule.at)}</p>
          {schedule.video && <p className="mx-auto mt-2 line-clamp-1 max-w-xl text-[15px] text-white/85">{schedule.video.title}</p>}
        </div>

        {left > 0 || !now ? (
          <div className="flex items-start gap-3 sm:gap-6">
            {d > 0 && <Unit n={d} label="days" />}
            <Unit n={h} label="hours" />
            <Unit n={m} label="minutes" />
            <Unit n={s} label="seconds" />
          </div>
        ) : (
          <p className="text-display animate-pulse text-4xl sm:text-6xl">Starting…</p>
        )}

        <p className="text-[13px] text-white/70">
          {waiting <= 1 ? "You're the first one here." : `${waiting} people are waiting.`} Chat and voice are open.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <CalendarMenu
            event={{ title: roomName, start: schedule.at, url: roomUrl }}
            className="bg-white/15 text-white hover:bg-white/25"
          />
          {isHost && (
            <Button
              size="sm"
              disabled={starting}
              onClick={async () => {
                setStarting(true);
                await onStart();
                setStarting(false);
              }}
            >
              <Play className="fill-current" /> {starting ? "Starting…" : "Start Now"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
