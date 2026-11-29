"use client";

import { ChevronRight } from "lucide-react";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";
import { CreateRoomDialog } from "../create-room-dialog";
import { JoinCodeDialog } from "../join-code-dialog";

/** Closing call to action with a spotlight that follows the cursor. */
export function FinalCta() {
  const reduce = useReducedMotion();
  const x = useMotionValue(50);
  const y = useMotionValue(50);
  const bg = useMotionTemplate`radial-gradient(600px circle at ${x}% ${y}%, rgba(255,61,165,0.22), rgba(61,225,255,0.12) 40%, transparent 70%)`;
  return (
    <section className="px-5 pb-28">
      <div
        onPointerMove={(e) => {
          if (reduce) return;
          const r = e.currentTarget.getBoundingClientRect();
          x.set(((e.clientX - r.left) / r.width) * 100);
          y.set(((e.clientY - r.top) / r.height) * 100);
        }}
        className="relative mx-auto max-w-6xl overflow-hidden rounded-[40px] bg-card px-6 py-24 text-center shadow-apple-lg ring-1 ring-black/5 sm:py-32 dark:ring-white/10"
      >
        <motion.div aria-hidden style={{ background: bg }} className="pointer-events-none absolute inset-0" />
        <motion.h2
          initial={{ opacity: 0, y: 30, filter: "blur(12px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true }}
          transition={{ duration: 0.9, ease: [0.32, 0.72, 0, 1] }}
          className="text-display relative text-[clamp(2.75rem,8vw,6.5rem)] leading-none"
        >
          Your crew.
          <br />
          <span className="bg-gradient-to-r from-brand-pink via-[#9b5cff] to-[#18a8c9] dark:via-brand-cyan dark:to-brand-lime bg-clip-text text-transparent">One couch.</span>
        </motion.h2>
        <p className="relative mx-auto mt-6 max-w-md text-lg text-muted-foreground">
          Start a party in seconds, send the link, and watch together from anywhere.
        </p>
        <div className="relative mt-9 flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-6">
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
      </div>
    </section>
  );
}
