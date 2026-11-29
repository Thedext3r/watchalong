"use client";

import { motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { Logo } from "@/components/site/logo";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CreateRoomDialog } from "../create-room-dialog";

/** Transparent over the hero, frosted glass once you scroll, with a reading-progress line. */
export function Nav() {
  const { scrollY, scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 200, damping: 30 });
  const [solid, setSolid] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => setSolid(v > 24));
  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-[background-color,border-color,backdrop-filter] duration-300",
        solid ? "glass border-separator/50" : "border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-12 max-w-6xl items-center justify-between px-5">
        <Logo />
        <nav className="flex items-center gap-1 text-[13px]">
          {[
            ["#live", "Live Now"],
            ["#upcoming", "Upcoming"],
            ["#features", "Features"],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="hidden rounded-full px-3 py-1.5 text-foreground/80 hover:text-foreground sm:block">
              {label}
            </Link>
          ))}
          <ThemeToggle />
          <CreateRoomDialog>
            <Button size="xs" className="ml-1 px-3">
              Start a Party
            </Button>
          </CreateRoomDialog>
        </nav>
      </div>
      <motion.div
        aria-hidden
        style={{ scaleX: progress }}
        className="absolute inset-x-0 -bottom-px h-[2px] origin-left bg-gradient-to-r from-brand-pink via-brand-cyan to-brand-lime"
      />
    </header>
  );
}
