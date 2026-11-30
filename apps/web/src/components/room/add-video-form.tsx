"use client";

import { parseMediaUrl } from "@watchalong/shared";
import { Link2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Capsule field, like Safari's address bar, with Play and Add actions. */
export function AddVideoForm({
  onPlayNow,
  onQueue,
  disabled,
  queueOnly,
}: {
  onPlayNow: (url: string) => Promise<boolean>;
  onQueue: (url: string) => Promise<boolean>;
  disabled?: boolean;
  /** Before a scheduled party starts, videos can only be lined up. */
  queueOnly?: boolean;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<"play" | "queue" | null>(null);
  const valid = parseMediaUrl(url) !== null;
  const invalid = url.trim().length > 0 && !valid;

  const run = async (kind: "play" | "queue") => {
    if (!valid || busy) return;
    const submitted = url;
    setBusy(kind);
    const ok = await (kind === "play" ? onPlayNow : onQueue)(submitted.trim());
    setBusy(null);
    // Only clear if the user hasn't started typing another link meanwhile.
    if (ok) setUrl((current) => (current === submitted ? "" : current));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run("queue");
      }}
      className={cn(
        "flex items-center gap-1.5 rounded-full border border-transparent bg-fill p-1 pl-4 transition-[background-color,border-color,box-shadow] duration-200 ease-apple focus-within:border-link/50 focus-within:bg-card focus-within:ring-4 focus-within:ring-ring/20",
        invalid && "border-destructive/50",
        disabled && "opacity-60",
      )}
    >
      <Link2 className="size-4 shrink-0 text-label-secondary" />
      <input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder={disabled ? "Only the host can add videos" : "Paste a YouTube, Google Drive, Twitch, or Kick link"}
        disabled={disabled}
        aria-label="Video link"
        aria-invalid={invalid}
        suppressHydrationWarning
        className="h-9 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-label-secondary"
      />
      <Button type="submit" variant="secondary" size="sm" disabled={disabled || !valid || !!busy} className="bg-card dark:bg-fill-strong">
        {busy === "queue" ? (
          "Adding…"
        ) : (
          <>
            <span className="sm:hidden">Add</span>
            <span className="max-sm:hidden">Add to Up Next</span>
          </>
        )}
      </Button>
      {!queueOnly && (
        <Button type="button" size="sm" disabled={disabled || !valid || !!busy} onClick={() => run("play")}>
          {busy === "play" ? "Loading…" : "Play"}
        </Button>
      )}
    </form>
  );
}
