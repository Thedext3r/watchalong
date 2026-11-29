"use client";

import { Globe, Lock, MonitorSmartphone, Sparkles } from "lucide-react";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";

const TILES = [
  {
    icon: Sparkles,
    color: "#ff2d55",
    title: "Reactions that fly.",
    body: "Tap an emoji and it floats across everyone's screen, with your name on it.",
    art: (
      <div className="flex items-end justify-center gap-3 text-5xl">
        <span className="animate-bounce [animation-duration:2.2s]">🔥</span>
        <span className="mb-8 animate-bounce [animation-delay:0.4s] [animation-duration:2.6s]">😂</span>
        <span className="animate-bounce [animation-delay:0.8s] [animation-duration:2.4s]">🎉</span>
      </div>
    ),
  },
  {
    icon: Lock,
    color: "#8e8e93",
    title: "Private by default.",
    body: "Unlisted unless you say otherwise. Add a password when it matters.",
    art: (
      <div className="flex justify-center gap-2.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <span key={i} className="size-3.5 rounded-full bg-foreground/80" />
        ))}
      </div>
    ),
  },
  {
    icon: MonitorSmartphone,
    color: "#0a84ff",
    title: "Works everywhere.",
    body: "Phone, tablet or laptop. No app, no account. Just a link.",
    art: (
      <div className="flex items-end justify-center gap-3">
        <span className="h-16 w-24 rounded-lg border-4 border-foreground/80" />
        <span className="h-12 w-8 rounded-md border-[3px] border-foreground/80" />
      </div>
    ),
  },
  {
    icon: Globe,
    color: "#30d158",
    title: "Free. Really.",
    body: "No subscriptions and no sign-up. Bring the whole group chat.",
    art: <p className="text-display text-center text-6xl">$0</p>,
  },
];

function TiltCard({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const rx = useSpring(useTransform(py, [0, 1], [8, -8]), { stiffness: 200, damping: 18 });
  const ry = useSpring(useTransform(px, [0, 1], [-10, 10]), { stiffness: 200, damping: 18 });
  const gx = useTransform(px, (v) => `${v * 100}%`);
  const gy = useTransform(py, (v) => `${v * 100}%`);
  const shine = useMotionTemplate`radial-gradient(400px circle at ${gx} ${gy}, rgba(255,255,255,0.18), transparent 60%)`;
  return (
    <motion.div
      onPointerMove={(e) => {
        if (reduce) return;
        const r = e.currentTarget.getBoundingClientRect();
        px.set((e.clientX - r.left) / r.width);
        py.set((e.clientY - r.top) / r.height);
      }}
      onPointerLeave={() => {
        px.set(0.5);
        py.set(0.5);
      }}
      style={reduce ? undefined : { rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      className="group relative h-full overflow-hidden rounded-[28px] bg-card p-7 shadow-apple ring-1 ring-black/5 dark:ring-white/10"
    >
      <motion.div aria-hidden style={{ background: shine }} className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      {children}
    </motion.div>
  );
}

export function TiltTiles() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-16">
      <h2 className="text-display max-w-2xl text-4xl sm:text-5xl">
        The little things. <span className="text-muted-foreground">Done right.</span>
      </h2>
      <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {TILES.map((t, i) => (
          <motion.div
            key={t.title}
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ delay: i * 0.08, duration: 0.7, ease: [0.32, 0.72, 0, 1] }}
          >
            <TiltCard>
              <span className="grid size-10 place-items-center rounded-xl text-white" style={{ background: t.color }}>
                <t.icon className="size-5" />
              </span>
              <h3 className="text-display mt-5 text-2xl">{t.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{t.body}</p>
              <div className="mt-8 flex h-24 items-center justify-center">{t.art}</div>
            </TiltCard>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
