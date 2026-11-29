import Link from "next/link";
import { cn } from "@/lib/utils";

/* Brand files live in /public/brand (sources: syncd-logo-files). */

/** App icon: the lime squircle with the TV. */
export function LogoMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/syncd-app-icon.svg" alt="" aria-hidden className={cn("size-7 shrink-0 select-none", className)} draggable={false} />
  );
}

/** The SYNCD wordmark: colour on dark, solid black on light. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-block h-[18px] shrink-0", className)} role="img" aria-label="Syncd">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/syncd-wordmark-black.svg" alt="" className="h-full w-auto dark:hidden" draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/syncd-wordmark.svg" alt="" className="hidden h-full w-auto dark:block" draggable={false} />
    </span>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" aria-label="Syncd home" className={cn("flex items-center gap-1.5", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/syncd-mark-simple.svg" alt="" aria-hidden className="size-8 shrink-0 select-none" draggable={false} />
      <Wordmark />
    </Link>
  );
}
