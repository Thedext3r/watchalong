"use client";

import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useRef } from "react";

const TEXT =
  "Syncd turns any YouTube video or live stream into a shared moment. One link, and everyone is in. Same frame, same second. Talk over it, react to it, and decide together what plays next.";

function Word({ word, progress, range }: { word: string; progress: MotionValue<number>; range: [number, number] }) {
  const opacity = useTransform(progress, range, [0.14, 1]);
  // Opacity only: a blur filter on every word, updated each scroll frame, made phones lag.
  return (
    <motion.span style={{ opacity }} className="mr-[0.25em] inline-block">
      {word}
    </motion.span>
  );
}

/** Apple-style paragraph whose words light up as you scroll through it. */
export function ScrollWords() {
  const ref = useRef<HTMLParagraphElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });
  const words = TEXT.split(" ");
  return (
    <section className="mx-auto max-w-5xl px-5 py-28 sm:py-40">
      <p ref={ref} className="text-display text-[clamp(2rem,5.2vw,4.25rem)] leading-[1.1]">
        {reduce
          ? TEXT
          : words.map((w, i) => (
              <Word key={i} word={w} progress={scrollYProgress} range={[i / words.length, (i + 1) / words.length]} />
            ))}
      </p>
    </section>
  );
}
