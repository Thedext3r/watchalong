"use client";

import { ROOM_CODE_LENGTH, ROOM_CODE_RE } from "@watchalong/shared";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Pull a room code out of a pasted link or raw text. */
function extractCode(input: string): string {
  const s = input.trim();
  const fromUrl = s.match(/\/r\/([a-z0-9]+)/i)?.[1] ?? s;
  return fromUrl.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Six separate boxes, like a verification code field on iOS. */
export function JoinCodeDialog({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [chars, setChars] = useState<string[]>(Array(ROOM_CODE_LENGTH).fill(""));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const code = chars.join("");
  const ready = code.length === ROOM_CODE_LENGTH && ROOM_CODE_RE.test(code);

  const go = (c: string) => {
    if (ROOM_CODE_RE.test(c)) router.push(`/r/${c}`);
  };

  const fill = (start: number, text: string) => {
    const clean = extractCode(text);
    // A pasted link or a full code jumps straight in.
    if (clean.length >= ROOM_CODE_LENGTH && (text.includes("/r/") || start === 0)) {
      const full = clean.slice(0, ROOM_CODE_LENGTH);
      setChars(full.split(""));
      if (text.includes("/r/") && ROOM_CODE_RE.test(clean)) return go(clean);
      refs.current[ROOM_CODE_LENGTH - 1]?.focus();
      return;
    }
    const next = [...chars];
    let i = start;
    for (const ch of clean) {
      if (i >= ROOM_CODE_LENGTH) break;
      next[i++] = ch;
    }
    setChars(next);
    refs.current[Math.min(i, ROOM_CODE_LENGTH - 1)]?.focus();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setChars(Array(ROOM_CODE_LENGTH).fill(""));
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[420px]">
        <form
          className="grid gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) go(code);
          }}
        >
          <DialogHeader className="items-center pt-2 text-center">
            <DialogTitle>Join a Room</DialogTitle>
            <DialogDescription>Enter the 6‑character code, or paste a room link.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-center gap-2" onPaste={(e) => {
            e.preventDefault();
            fill(0, e.clipboardData.getData("text"));
          }}>
            {chars.map((c, i) => (
              <input
                key={i}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                value={c}
                inputMode="text"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                autoFocus={i === 0}
                maxLength={1}
                aria-label={`Character ${i + 1}`}
                onChange={(e) => fill(i, e.target.value.slice(-1))}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !chars[i] && i > 0) {
                    const next = [...chars];
                    next[i - 1] = "";
                    setChars(next);
                    refs.current[i - 1]?.focus();
                  } else if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
                  else if (e.key === "ArrowRight" && i < ROOM_CODE_LENGTH - 1) refs.current[i + 1]?.focus();
                }}
                className={cn(
                  "h-12 w-full min-w-0 max-w-12 rounded-xl border border-transparent bg-fill text-center font-mono text-2xl font-semibold uppercase outline-none transition-all duration-200 ease-apple focus:border-link/60 focus:bg-card focus:ring-4 focus:ring-ring/25 sm:h-14 sm:max-w-14",
                  c && "bg-card ring-1 ring-border",
                )}
              />
            ))}
          </div>
          <Button type="submit" size="lg" disabled={!ready} className="w-full">
            Join
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
