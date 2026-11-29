"use client";

import { ChevronRight } from "lucide-react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { usePublicRooms } from "@/hooks/use-public-rooms";
import { CreateRoomDialog } from "../create-room-dialog";
import { JoinCodeDialog } from "../join-code-dialog";

const USES = ["esports finals", "live streams", "premieres", "launch events", "music drops", "match day", "watch-alongs"];

/** A layer that drifts with the pointer; deeper layers move more. */
function Parallax({
  mx,
  my,
  depth,
  className,
  children,
}: {
  mx: MotionValue<number>;
  my: MotionValue<number>;
  depth: number;
  className?: string;
  children: React.ReactNode;
}) {
  const x = useTransform(mx, (v) => v * depth);
  const y = useTransform(my, (v) => v * depth);
  return (
    <motion.div style={{ x, y }} className={className}>
      {children}
    </motion.div>
  );
}

function Bubble({ name, color, text, delay }: { name: string; color: string; text: string; delay: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: [0, -8, 0] }}
      transition={{
        opacity: { delay, duration: 0.6 },
        scale: { delay, type: "spring", stiffness: 260, damping: 20 },
        y: { delay: delay + 0.6, duration: 5 + delay, repeat: Infinity, ease: "easeInOut" },
      }}
      className="flex items-end gap-2"
    >
      <span
        className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white shadow-lg"
        style={{ background: color }}
      >
        {name[0]}
      </span>
      <div className="glass rounded-[18px] rounded-bl-md bg-card/80 px-3.5 py-2 text-[14px] shadow-apple ring-1 ring-black/5 dark:ring-white/10">
        <p className="text-[11px] font-semibold" style={{ color }}>
          {name}
        </p>
        {text}
      </div>
    </motion.div>
  );
}

function FloatingEmoji({ emoji, delay, className }: { emoji: string; delay: number; className: string }) {
  return (
    <motion.span
      aria-hidden
      className={`absolute text-4xl drop-shadow-xl select-none sm:text-5xl ${className}`}
      initial={{ opacity: 0, y: 40, scale: 0.6 }}
      animate={{ opacity: [0, 1, 1, 0], y: [40, 0, -60, -120], scale: [0.6, 1.1, 1, 0.9], rotate: [0, -8, 6, 0] }}
      transition={{ duration: 6, delay, repeat: Infinity, repeatDelay: 1.5, ease: "easeOut" }}
    >
      {emoji}
    </motion.span>
  );
}

export function Hero() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [i, setI] = useState(0);
  const { live } = usePublicRooms();
  const liveCount = live?.length ?? 0;
  const watching = live?.reduce((n, r) => n + r.memberCount, 0) ?? 0;

  // Pointer parallax
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const mx = useSpring(rawX, { stiffness: 60, damping: 20 });
  const my = useSpring(rawY, { stiffness: 60, damping: 20 });

  // Scroll: headline lifts and fades, decorations spread out
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const titleY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -140]);
  const titleOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const titleScale = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 0.92]);
  const leftOut = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -220]);
  const rightOut = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 220]);

  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setI((n) => (n + 1) % USES.length), 2200);
    return () => clearInterval(t);
  }, [reduce]);

  const onMove = (e: React.PointerEvent) => {
    if (reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    rawX.set(((e.clientX - r.left) / r.width - 0.5) * 40);
    rawY.set(((e.clientY - r.top) / r.height - 0.5) * 40);
  };

  const words = ["Watch", "together."];

  return (
    <section ref={ref} onPointerMove={onMove} className="relative isolate pt-24 pb-10 sm:pt-32">
      {/* Aurora */}
      <Parallax
        mx={mx}
        my={my}
        depth={-0.6}
        className="pointer-events-none absolute inset-x-0 -top-20 -bottom-40 -z-10 [mask-image:linear-gradient(to_bottom,black_55%,transparent)]"
      >
        <motion.div
          className="absolute top-[-10%] left-[10%] size-[42rem] rounded-full bg-[#ff2d55]/25 blur-[120px] dark:bg-[#ff2d55]/30"
          animate={reduce ? undefined : { x: [0, 80, -40, 0], y: [0, 40, 80, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute top-[5%] right-[5%] size-[36rem] rounded-full bg-[#5e5ce6]/25 blur-[120px] dark:bg-[#5e5ce6]/35"
          animate={reduce ? undefined : { x: [0, -60, 30, 0], y: [0, 60, -20, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute top-[35%] left-[35%] size-[28rem] rounded-full bg-[#ff9f0a]/20 blur-[120px]"
          animate={reduce ? undefined : { x: [0, 50, -50, 0], y: [0, -40, 30, 0] }}
          transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
        />
      </Parallax>

      {/* Floating chat, left */}
      <motion.div style={{ x: leftOut }} className="pointer-events-none absolute top-[26rem] left-[3%] hidden w-60 xl:block">
        <Parallax mx={mx} my={my} depth={1.2} className="grid gap-5">
          <Bubble name="Maya" color="#ff2d55" text="the clutch 😭😭" delay={0.9} />
          <div className="ml-10">
            <Bubble name="Leo" color="#0a84ff" text="W be legit" delay={1.4} />
          </div>
        </Parallax>
      </motion.div>

      {/* Floating chat, right */}
      <motion.div style={{ x: rightOut }} className="pointer-events-none absolute top-[30rem] right-[3%] hidden w-60 xl:block">
        <Parallax mx={mx} my={my} depth={1.6} className="grid gap-5">
          <Bubble name="Sam" color="#30d158" text="who's in voice? 🎙️" delay={1.2} />
          <div className="-ml-6">
            <Bubble name="Ari" color="#ff9f0a" text="nice be goblin" delay={1.8} />
          </div>
        </Parallax>
      </motion.div>

      {/* Floating reactions */}
      {!reduce && (
        <Parallax mx={mx} my={my} depth={2.2} className="pointer-events-none absolute inset-0 hidden md:block">
          <FloatingEmoji emoji="🔥" delay={0.5} className="top-[78%] left-[12%]" />
          <FloatingEmoji emoji="😂" delay={2.2} className="top-[74%] right-[12%]" />
          <FloatingEmoji emoji="🎉" delay={3.6} className="top-[18%] left-[16%]" />
          <FloatingEmoji emoji="❤️" delay={4.8} className="top-[16%] right-[16%]" />
        </Parallax>
      )}

      <motion.div style={{ y: titleY, opacity: titleOpacity, scale: titleScale }} className="relative px-5 text-center">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          {liveCount > 0 ? (
            // Something is on right now: make jumping in the first thing people see.
            <a
              href="#live"
              className="glass group inline-flex items-center gap-2 rounded-full bg-card/70 py-1.5 pr-3 pl-2.5 text-[13px] font-medium shadow-apple ring-1 ring-black/5 transition-transform hover:scale-[1.02] dark:ring-white/10"
            >
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-system-red opacity-75" />
                <span className="relative inline-flex size-2.5 rounded-full bg-system-red" />
              </span>
              <span className="tabular-nums">
                {liveCount} {liveCount === 1 ? "party" : "parties"} live now
                {watching > 0 && <span className="text-muted-foreground"> · {watching} watching</span>}
              </span>
              <span className="font-semibold text-primary">Join</span>
              <ChevronRight className="-ml-1 size-3.5 text-primary transition-transform group-hover:translate-x-0.5" />
            </a>
          ) : (
            <CreateRoomDialog scheduled>
              <button
                type="button"
                className="glass group inline-flex items-center gap-2 rounded-full bg-card/70 py-1.5 pr-3 pl-1.5 text-[13px] font-medium shadow-apple ring-1 ring-black/5 transition-transform hover:scale-[1.02] dark:ring-white/10"
              >
                <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">New</span>
                Schedule watch parties ahead of time
                <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </button>
            </CreateRoomDialog>
          )}
        </motion.div>

        <h1 className="text-display mx-auto mt-8 max-w-5xl text-[clamp(3.25rem,11vw,9rem)] leading-[0.95]">
          {words.map((w, n) => (
            <motion.span
              key={w}
              className="inline-block"
              initial={{ opacity: 0, y: 40, filter: "blur(14px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ delay: 0.15 + n * 0.12, duration: 0.9, ease: [0.32, 0.72, 0, 1] }}
            >
              {w}
              {n < words.length - 1 && " "}
            </motion.span>
          ))}
        </h1>

        <motion.p
          className="text-display mt-4 text-[clamp(1.6rem,4.5vw,3.25rem)] text-muted-foreground"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5, duration: 0.8 }}
        >
          Made for{" "}
          <span className="relative inline-flex min-w-[6ch] justify-start text-left">
            <AnimatePresence mode="wait">
              <motion.span
                key={USES[i]}
                className="bg-gradient-to-r from-[#ff6a3d] via-[#ff2d55] to-[#bf5af2] bg-clip-text pb-[0.08em] text-transparent"
                initial={{ opacity: 0, y: "45%", filter: "blur(8px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: "-45%", filter: "blur(8px)" }}
                transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
              >
                {USES[i]}.
              </motion.span>
            </AnimatePresence>
          </span>
        </motion.p>

        <motion.p
          className="mx-auto mt-6 max-w-xl text-lg text-pretty text-muted-foreground sm:text-xl"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.75, duration: 0.8 }}
        >
          Turn any YouTube video or live stream into a watch party. Perfect sync, voice and chat, reactions, and a shared
          queue. Free, with nothing to install.
        </motion.p>

        <motion.div
          className="mt-9 flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-6"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.9, duration: 0.7 }}
        >
          <CreateRoomDialog>
            <Button size="xl" className="shadow-[0_8px_30px_rgba(0,113,227,0.35)]">
              Start a Watch Party
            </Button>
          </CreateRoomDialog>
          <JoinCodeDialog>
            <Button variant="link" className="h-12 text-[17px]">
              Join with a code <ChevronRight className="size-4" />
            </Button>
          </JoinCodeDialog>
        </motion.div>
      </motion.div>
    </section>
  );
}
