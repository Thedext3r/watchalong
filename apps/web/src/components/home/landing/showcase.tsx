"use client";

import { Hand, Mic, Pause, SkipBack, SkipForward, Users, Volume2 } from "lucide-react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import Image from "next/image";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

const CHAT = [
  { n: "Maya", c: "#ff2d55", t: "the clutch 😭😭" },
  { n: "Leo", c: "#0a84ff", t: "rewind it, Sam missed it" },
  { n: "You", c: "#0a84ff", t: "on it", mine: true },
  { n: "Sam", c: "#30d158", t: "W be legit" },
  { n: "Ari", c: "#ff9f0a", t: "nice be goblin" },
];

const VOICE = [
  { n: "M", c: "#ff2d55" },
  { n: "L", c: "#0a84ff" },
  { n: "S", c: "#30d158" },
  { n: "A", c: "#ff9f0a" },
];

/**
 * Apple-style product reveal: the window starts tilted back in 3D and straightens
 * as you scroll, while the room comes alive (chat, reactions, voice).
 */
export function Showcase() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });

  const rotateX = useTransform(p, [0, 0.42], [reduce ? 0 : 32, 0]);
  const scale = useTransform(p, [0, 0.42], [reduce ? 1 : 0.82, 1]);
  const y = useTransform(p, [0, 0.42], [reduce ? 0 : 80, 0]);
  const glow = useTransform(p, [0.1, 0.45], [0, 1]);
  const photoScale = useTransform(p, [0.2, 1], [1.12, 1]);
  const progressWidth = useTransform(p, [0.2, 0.9], ["38%", "72%"]);

  // Reveal chat bubbles one by one as the window settles.
  const [shown, setShown] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const n = Math.max(0, Math.min(CHAT.length, Math.floor((v - 0.22) / 0.05)));
    setShown((s) => (s === n ? s : n));
  });

  return (
    <section ref={ref} className="relative px-5 pt-6 pb-24 [perspective:1600px] sm:pb-32">
      <motion.div
        aria-hidden
        style={{ opacity: glow }}
        className="pointer-events-none absolute inset-x-0 top-1/4 -z-10 mx-auto h-[70%] max-w-5xl rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,61,165,0.2),rgba(61,225,255,0.25)_45%,transparent_70%)] blur-3xl"
      />
      <motion.div
        style={{ rotateX, scale, y, transformOrigin: "50% 0%" }}
        className="mx-auto max-w-5xl overflow-hidden rounded-[22px] bg-card shadow-[0_40px_120px_-20px_rgba(0,0,0,0.45)] ring-1 ring-black/5 will-change-transform dark:ring-white/10"
      >
        {/* Window chrome */}
        <div className="flex h-11 items-center gap-2 border-b border-separator/60 px-4">
          <span className="size-3 rounded-full bg-[#ff5f57]" />
          <span className="size-3 rounded-full bg-[#febc2e]" />
          <span className="size-3 rounded-full bg-[#28c840]" />
          <span className="mx-auto text-[13px] font-semibold">Grand Finals Watch Party</span>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Users className="size-3.5" /> 128
          </span>
        </div>

        <div className="grid md:grid-cols-[1fr_270px]">
          <div className="p-3 sm:p-4">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
              <motion.div style={{ scale: photoScale }} className="absolute inset-0">
                <Image
                  src="/images/watch-party.jpg"
                  alt="Friends together at sunset by the Bosphorus Bridge"
                  fill
                  sizes="(min-width: 1024px) 700px, 100vw"
                  className="object-cover object-[50%_35%]"
                  priority
                />
              </motion.div>
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/10" />

              <span className="glass-dark absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide text-white">
                <span className="size-1.5 animate-pulse rounded-full bg-[#ff3b30]" /> LIVE
              </span>

              {/* Rising reactions */}
              {!reduce &&
                ["🔥", "😂", "❤️", "🎉", "👏"].map((e, i) => (
                  <motion.span
                    key={e}
                    className="absolute bottom-16 text-3xl drop-shadow-lg sm:text-4xl"
                    style={{ right: `${3 + (i % 2) * 3}%` }}
                    initial={{ opacity: 0, y: 0 }}
                    animate={{ opacity: [0, 1, 1, 0], y: [0, -40, -110, -170], scale: [0.6, 1.15, 1, 0.9] }}
                    transition={{ duration: 3.6, delay: i * 0.9, repeat: Infinity, repeatDelay: 2.2, ease: "easeOut" }}
                  >
                    {e}
                  </motion.span>
                ))}

              {/* Controls */}
              <div className="glass-dark absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-2xl px-4 py-2.5 text-white sm:inset-x-8">
                <SkipBack className="size-4 fill-current" />
                <Pause className="size-5 fill-current" />
                <SkipForward className="size-4 fill-current" />
                <span className="font-mono text-[11px] text-white/80">1:12:07</span>
                <div className="h-1 flex-1 rounded-full bg-white/25">
                  <motion.div className="h-full rounded-full bg-white" style={{ width: progressWidth }} />
                </div>
                <Volume2 className="hidden size-4 sm:block" />
              </div>
            </div>

            {/* Voice strip */}
            <div className="mt-3 hidden items-center gap-3 rounded-2xl bg-fill/60 px-3 py-2 sm:flex dark:bg-fill">
              <span className="grid size-7 place-items-center rounded-[8px] bg-system-green text-white">
                <Mic className="size-3.5" />
              </span>
              <span className="text-[13px] font-semibold">Voice</span>
              <div className="flex -space-x-1.5">
                {VOICE.map((v, i) => (
                  <motion.span
                    key={v.n}
                    className="grid size-7 place-items-center rounded-full text-[10px] font-semibold text-white ring-2 ring-card"
                    style={{ background: v.c }}
                    animate={reduce || i % 2 ? undefined : { boxShadow: ["0 0 0 0px #30d158", "0 0 0 3px #30d158", "0 0 0 0px #30d158"] }}
                    transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.5 }}
                  >
                    {v.n}
                  </motion.span>
                ))}
              </div>
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-system-orange/15 px-2 py-0.5 text-[11px] font-semibold text-system-orange">
                <Hand className="size-3" /> 2 hands raised
              </span>
            </div>
          </div>

          {/* Chat */}
          <div className="hidden flex-col gap-1.5 border-l border-separator/60 p-4 text-[13px] md:flex">
            <div className="mb-2 grid h-7 grid-cols-2 rounded-[9px] bg-fill p-[2px] text-[11px] font-semibold">
              <span className="grid place-items-center rounded-[7px] bg-card shadow-sm dark:bg-[#636366]">Chat</span>
              <span className="grid place-items-center text-muted-foreground">People · 128</span>
            </div>
            {CHAT.map((m, i) => (
              <motion.div
                key={i}
                initial={false}
                animate={i < shown || reduce ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 10, scale: 0.94 }}
                transition={{ type: "spring", stiffness: 380, damping: 28 }}
                className={cn("flex flex-col", m.mine ? "items-end" : "items-start")}
              >
                {!m.mine && <span className="mb-0.5 ml-2 text-[10px] text-muted-foreground">{m.n}</span>}
                <span
                  className={cn(
                    "max-w-[90%] rounded-[16px] px-3 py-1.5",
                    m.mine ? "bg-primary text-primary-foreground" : "bg-bubble-other",
                  )}
                >
                  {m.t}
                </span>
              </motion.div>
            ))}
            <div className="mt-auto flex gap-1">
              {["❤️", "😂", "🔥", "🎉"].map((e) => (
                <span key={e} className="grid flex-1 place-items-center rounded-full bg-fill/70 py-1 text-sm dark:bg-fill">
                  {e}
                </span>
              ))}
            </div>
            <div className="h-8 rounded-full border border-separator bg-background" />
          </div>
        </div>
      </motion.div>
    </section>
  );
}
