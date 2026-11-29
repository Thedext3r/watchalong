import Link from "next/link";
import { useId } from "react";
import { cn } from "@/lib/utils";

/** The couch glyph: backrest with a play triangle cut out, arms, seat and legs. */
export function CouchGlyph({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <mask id={id}>
          <rect width="24" height="24" fill="white" />
          <path d="M10.6 7.5v4.1a.4.4 0 0 0 .6.35l3.5-2.05a.4.4 0 0 0 0-.7l-3.5-2.05a.4.4 0 0 0-.6.35Z" fill="black" />
        </mask>
      </defs>
      <g fill="currentColor" mask={`url(#${id})`}>
        <rect x="5" y="5.5" width="14" height="8" rx="2.6" />
        <rect x="2.25" y="10" width="4.25" height="7.25" rx="2.1" />
        <rect x="17.5" y="10" width="4.25" height="7.25" rx="2.1" />
        <rect x="5.5" y="12.75" width="13" height="4.5" rx="1.4" />
        <rect x="3.6" y="16.5" width="1.7" height="2.4" rx=".85" />
        <rect x="18.7" y="16.5" width="1.7" height="2.4" rx=".85" />
      </g>
    </svg>
  );
}

/** App icon: Apple-style squircle with a warm gradient. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative grid size-7 shrink-0 place-items-center rounded-[28%] bg-gradient-to-br from-[#ff6a3d] via-[#ff4f5e] to-[#ff2d78] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1px_2px_rgba(0,0,0,0.15)]",
        className,
      )}
      aria-hidden
    >
      <CouchGlyph className="size-[68%] drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]" />
    </span>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2 text-[17px] font-semibold tracking-tight", className)}>
      <LogoMark />
      Couch
    </Link>
  );
}
