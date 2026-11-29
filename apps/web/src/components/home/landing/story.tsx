"use client";

import { CalendarClock, Crown, MessageSquareText, Mic, Shield, ThumbsUp } from "lucide-react";
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    kicker: "Sync",
    title: "Press play once.",
    body: "Everyone lands on the same frame, then stays there. Live streams start at the live moment for every viewer.",
  },
  {
    kicker: "Voice",
    title: "Talk like you're in the same room.",
    body: "Hop into voice with one tap. Hosts decide who can speak, and listeners can raise a hand.",
  },
  {
    kicker: "Up Next",
    title: "Everyone gets a say.",
    body: "Anyone can line up a video. Votes push the crowd favorite to the top, and it plays on its own.",
  },
  {
    kicker: "Roles",
    title: "You run the room.",
    body: "Moderators, chat moderators and speakers. Lock the remote, mute the noise, keep it fun.",
  },
  {
    kicker: "Schedule",
    title: "Plan it. Show up.",
    body: "Set a time and share the link. People wait in the lobby, and it goes live for everyone at once.",
  },
];

function SyncVisual() {
  const people = [
    { n: "Maya", c: "#ff2d55", d: "iPhone" },
    { n: "Leo", c: "#0a84ff", d: "MacBook" },
    { n: "Sam", c: "#30d158", d: "Windows PC" },
    { n: "Ari", c: "#ff9f0a", d: "iPad" },
  ];
  return (
    <div className="grid gap-4">
      {people.map((p, i) => (
        <div key={p.n} className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold text-white" style={{ background: p.c }}>
            {p.n[0]}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex justify-between text-[12px] text-muted-foreground">
              <span>{p.d}</span>
              <span className="font-mono tabular-nums">1:12:07</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-fill-strong">
              <motion.div
                className="h-full rounded-full bg-foreground"
                initial={{ width: `${30 + i * 9}%` }}
                animate={{ width: "64%" }}
                transition={{ type: "spring", stiffness: 70, damping: 14, delay: 0.15 + i * 0.08 }}
              />
            </div>
          </div>
        </div>
      ))}
      <p className="mt-2 text-center text-[13px] font-semibold text-system-green">All 4 in sync</p>
    </div>
  );
}

function VoiceVisual() {
  const people = [
    { n: "M", c: "#ff2d55", talking: true },
    { n: "L", c: "#0a84ff" },
    { n: "S", c: "#30d158", talking: true },
    { n: "A", c: "#ff9f0a", hand: true },
  ];
  return (
    <div className="flex flex-col items-center gap-8">
      <div className="flex gap-5">
        {people.map((p, i) => (
          <div key={p.n} className="relative">
            <motion.span
              className="grid size-16 place-items-center rounded-full text-xl font-semibold text-white"
              style={{ background: p.c }}
              animate={p.talking ? { boxShadow: ["0 0 0 0px #30d158", "0 0 0 5px #30d158", "0 0 0 0px #30d158"] } : undefined}
              transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.3 }}
            >
              {p.n}
            </motion.span>
            {p.hand && (
              <motion.span
                className="absolute -right-1 -bottom-1 grid size-7 place-items-center rounded-full bg-system-orange text-sm"
                animate={{ rotate: [0, 18, -8, 18, 0] }}
                transition={{ duration: 1.4, repeat: Infinity, repeatDelay: 1 }}
              >
                ✋
              </motion.span>
            )}
          </div>
        ))}
      </div>
      <div className="flex h-12 items-center gap-1">
        {Array.from({ length: 28 }).map((_, i) => (
          <motion.span
            key={i}
            className="w-1.5 rounded-full bg-system-green"
            animate={{ height: [6, 10 + ((i * 37) % 34), 6] }}
            transition={{ duration: 0.9 + (i % 5) * 0.12, repeat: Infinity, ease: "easeInOut", delay: (i % 7) * 0.07 }}
          />
        ))}
      </div>
      <div className="flex gap-3">
        <span className="grid size-12 place-items-center rounded-full bg-fill-strong">
          <Mic className="size-5" />
        </span>
        <span className="grid h-12 place-items-center rounded-full bg-system-red px-6 text-[15px] font-semibold text-white">Leave</span>
      </div>
    </div>
  );
}

function QueueVisual() {
  const base = [
    { id: "a", t: "Grand Finals: Game 5", g: "from-[#0a84ff] to-[#5e5ce6]", v: 3 },
    { id: "b", t: "Post-match Interviews", g: "from-[#ff9f0a] to-[#ff375f]", v: 5 },
    { id: "c", t: "Highlights Reel", g: "from-[#30d158] to-[#64d2ff]", v: 1 },
  ];
  const [items, setItems] = useState(base);
  // Reorder by votes shortly after showing, so the list visibly shuffles.
  useEffect(() => {
    const t = setTimeout(() => setItems([...base].sort((a, b) => b.v - a.v)), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ul className="grid gap-3">
      {items.map((q, i) => (
        <motion.li
          layout
          transition={{ type: "spring", stiffness: 300, damping: 26 }}
          key={q.id}
          className="flex items-center gap-3 rounded-2xl bg-fill/60 p-2.5 dark:bg-fill"
        >
          <div className={cn("aspect-video w-24 shrink-0 rounded-xl bg-gradient-to-br", q.g)} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold">{q.t}</p>
            {i === 0 && <p className="text-[12px] font-semibold text-primary">Plays next</p>}
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-semibold tabular-nums",
              i === 0 ? "bg-primary text-primary-foreground" : "bg-fill-strong",
            )}
          >
            <ThumbsUp className="size-3.5" /> {q.v}
          </span>
        </motion.li>
      ))}
    </ul>
  );
}

function RolesVisual() {
  const rows = [
    { icon: <Crown className="size-4" />, bg: "#ff9500", t: "Host", d: "Full control" },
    { icon: <Shield className="size-4" />, bg: "#0a84ff", t: "Moderator", d: "Playback and people" },
    { icon: <MessageSquareText className="size-4" />, bg: "#af52de", t: "Chat Moderator", d: "Delete and mute" },
    { icon: <Mic className="size-4" />, bg: "#34c759", t: "Speaker", d: "Can talk in voice" },
  ];
  return (
    <div className="overflow-hidden rounded-2xl bg-fill/60 dark:bg-fill">
      {rows.map((r, i) => (
        <motion.div
          key={r.t}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.08 * i, type: "spring", stiffness: 300, damping: 26 }}
          className={cn("flex items-center gap-3 px-4 py-3.5", i > 0 && "border-t border-separator/70")}
        >
          <span className="grid size-8 place-items-center rounded-[8px] text-white" style={{ background: r.bg }}>
            {r.icon}
          </span>
          <span className="text-[15px] font-semibold">{r.t}</span>
          <span className="ml-auto text-[13px] text-muted-foreground">{r.d}</span>
        </motion.div>
      ))}
    </div>
  );
}

function ScheduleVisual() {
  const [s, setS] = useState(5 * 60 + 12);
  useEffect(() => {
    const t = setInterval(() => setS((x) => (x > 0 ? x - 1 : 5 * 60 + 12)), 1000);
    return () => clearInterval(t);
  }, []);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-[#ff2d55] text-white">
        <CalendarClock className="size-7" />
      </span>
      <p className="text-[11px] font-semibold tracking-widest text-muted-foreground uppercase">Grand Finals starts in</p>
      <p className="text-display font-mono text-7xl tabular-nums">
        {mm}:{ss}
      </p>
      <p className="text-[15px] text-muted-foreground">42 people waiting in the lobby</p>
    </div>
  );
}

const VISUALS = [SyncVisual, VoiceVisual, QueueVisual, RolesVisual, ScheduleVisual];

/** Pinned section: the visual stays put while scrolling walks through each feature. */
export function Story() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const bar = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const i = Math.min(STEPS.length - 1, Math.max(0, Math.floor(v * STEPS.length)));
    setActive((a) => (a === i ? a : i));
  });
  const Visual = VISUALS[active];

  if (reduce) {
    return (
      <section id="features" className="mx-auto grid max-w-5xl gap-6 px-5 py-20 md:grid-cols-2">
        {STEPS.map((s, i) => {
          const V = VISUALS[i];
          return (
            <div key={s.kicker} className="rounded-[28px] bg-card p-8 shadow-apple">
              <p className="text-[13px] font-semibold text-[#ff2d55]">{s.kicker}</p>
              <h3 className="text-display mt-1 text-2xl">{s.title}</h3>
              <p className="mt-2 text-[15px] text-muted-foreground">{s.body}</p>
              <div className="mt-8">
                <V />
              </div>
            </div>
          );
        })}
      </section>
    );
  }

  return (
    <section id="features" ref={ref} className="relative scroll-mt-14" style={{ height: `${STEPS.length * 85}vh` }}>
      <div className="sticky top-0 flex h-dvh items-center overflow-hidden">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-5 md:grid-cols-2 md:gap-16">
          {/* Steps */}
          <div className="order-2 md:order-1">
            <div className="mb-8 h-1 w-full overflow-hidden rounded-full bg-fill-strong md:mb-10">
              <motion.div className="h-full rounded-full bg-gradient-to-r from-[#ff6a3d] via-[#ff2d55] to-[#bf5af2]" style={{ width: bar }} />
            </div>
            <ol className="grid gap-1 md:gap-3">
              {STEPS.map((s, i) => {
                const on = i === active;
                return (
                  <li key={s.kicker} className={cn("transition-all duration-500 ease-apple", on ? "opacity-100" : "opacity-30 max-md:hidden")}>
                    <p className={cn("text-[13px] font-semibold transition-colors", on ? "text-[#ff2d55]" : "text-muted-foreground")}>
                      {String(i + 1).padStart(2, "0")} · {s.kicker}
                    </p>
                    <h3 className={cn("text-display transition-all duration-500 ease-apple", on ? "text-3xl sm:text-4xl" : "text-xl")}>{s.title}</h3>
                    <AnimatePresence initial={false}>
                      {on && (
                        <motion.p
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.4, ease: [0.32, 0.72, 0, 1] }}
                          className="mt-2 max-w-md overflow-hidden text-[17px] leading-relaxed text-muted-foreground"
                        >
                          {s.body}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Visual */}
          <div className="relative order-1 md:order-2">
            <div className="pointer-events-none absolute -inset-10 -z-10 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,45,85,0.18),transparent_65%)] blur-2xl" />
            <div className="relative h-[340px] overflow-hidden rounded-[32px] bg-card p-7 shadow-apple-lg ring-1 ring-black/5 sm:h-[420px] sm:p-10 dark:ring-white/10">
              <AnimatePresence mode="wait">
                <motion.div
                  key={active}
                  initial={{ opacity: 0, scale: 0.94, y: 24, filter: "blur(10px)" }}
                  animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, scale: 1.04, y: -24, filter: "blur(10px)" }}
                  transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
                  className="flex h-full flex-col justify-center"
                >
                  <Visual />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
