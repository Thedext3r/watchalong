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
        {/* Radial gradients, not filter: blur(). A 140px blur on elements this big is very
            expensive on phone GPUs and could stop the page from showing at all. */}
        <motion.div
          className="absolute top-[-25%] left-[-5%] size-[52rem] rounded-full bg-[radial-gradient(closest-side,rgb(255_61_165/0.12),transparent)] dark:bg-[radial-gradient(closest-side,rgb(255_61_165/0.08),transparent)]"
          animate={reduce ? undefined : { x: [0, 80, -40, 0], y: [0, 40, 80, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute top-[-10%] right-[-10%] size-[54rem] rounded-full bg-[radial-gradient(closest-side,rgb(61_225_255/0.14),transparent)] dark:bg-[radial-gradient(closest-side,rgb(61_225_255/0.05),transparent)]"
          animate={reduce ? undefined : { x: [0, -60, 30, 0], y: [0, 60, -20, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute top-[20%] left-[20%] size-[44rem] rounded-full bg-[radial-gradient(closest-side,rgb(198_255_61/0.1),transparent)] dark:bg-[radial-gradient(closest-side,rgb(198_255_61/0.05),transparent)]"
          animate={reduce ? undefined : { x: [0, 50, -50, 0], y: [0, -40, 30, 0] }}
          transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
        />
      </Parallax>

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
        {/* Entrances use CSS animations: they run as soon as the page arrives, so phones
            don't stare at a black screen while JavaScript loads. */}
        <div className="animate-rise-in">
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
              <span className="font-semibold text-link">Join</span>
              <ChevronRight className="-ml-1 size-3.5 text-link transition-transform group-hover:translate-x-0.5" />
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
        </div>

        <h1 className="text-display mx-auto mt-8 max-w-5xl text-[clamp(3.25rem,11vw,9rem)] leading-[0.95]">
          {words.map((w, n) => (
            <span key={w} className="animate-rise-in inline-block" style={{ animationDelay: `${0.1 + n * 0.1}s` }}>
              {w}
              {n < words.length - 1 && " "}
            </span>
          ))}
        </h1>

        <p className="text-display animate-rise-in mt-4 text-[clamp(1.6rem,4.5vw,3.25rem)] text-muted-foreground [animation-delay:0.3s]">
          Made for{" "}
          <span className="relative inline-flex min-w-[6ch] justify-start text-left">
            <AnimatePresence mode="wait">
              <motion.span
                key={USES[i]}
                className="bg-gradient-to-r from-brand-pink via-[#9b5cff] to-[#18a8c9] dark:via-brand-cyan dark:to-brand-lime bg-clip-text pb-[0.08em] text-transparent"
                initial={{ opacity: 0, y: "45%" }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: "-45%" }}
                transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
              >
                {USES[i]}.
              </motion.span>
            </AnimatePresence>
          </span>
        </p>

        <p className="animate-rise-in mx-auto mt-6 max-w-xl text-lg text-pretty text-muted-foreground [animation-delay:0.4s] sm:text-xl">
          Turn any YouTube video, or a live stream on YouTube, Twitch or Kick, into a watch party. Perfect sync, voice and chat, reactions, and a shared
          queue. Free, with nothing to install.
        </p>

        <div className="animate-rise-in mt-9 flex flex-col items-center justify-center gap-4 [animation-delay:0.5s] sm:flex-row sm:gap-6">
          <CreateRoomDialog>
            <Button size="xl" className="shadow-[0_8px_30px_rgba(198,255,61,0.35)]">
              Start a Watch Party
            </Button>
          </CreateRoomDialog>
          <JoinCodeDialog>
            <Button variant="link" className="h-12 text-[17px]">
              Join with a code <ChevronRight className="size-4" />
            </Button>
          </JoinCodeDialog>
        </div>
      </motion.div>
    </section>
  );
}
