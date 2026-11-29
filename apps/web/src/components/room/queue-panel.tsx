"use client";

import type { QueueItem } from "@watchalong/shared";
import { Play, ThumbsUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Props {
  queue: QueueItem[];
  selfId: string;
  canControl: boolean;
  isStaff: boolean;
  onVote: (qid: string) => void;
  onRemove: (qid: string) => void;
  onPlayNow: (qid: string) => void;
  onClear: () => void;
  /** "shelf" scrolls horizontally like Apple TV's Up Next row; "list" stacks vertically. */
  layout: "shelf" | "list";
}

export function UpNext({ queue, selfId, canControl, isStaff, onVote, onRemove, onPlayNow, onClear, layout }: Props) {
  const header = (
    <div className={cn("flex items-baseline justify-between", layout === "list" && "px-4 pt-4")}>
      <h2 className="text-display text-xl">
        Up Next{queue.length > 0 && <span className="ml-2 text-[15px] font-medium text-label-secondary">{queue.length}</span>}
      </h2>
      {isStaff && queue.length > 0 && (
        <Button variant="link" size="sm" className="px-0" onClick={onClear}>
          Clear
        </Button>
      )}
    </div>
  );

  if (queue.length === 0) {
    return (
      <section className={cn(layout === "list" && "flex-1")}>
        {header}
        <div
          className={cn(
            "mt-3 grid place-items-center rounded-2xl border border-dashed border-separator px-6 py-8 text-center",
            layout === "list" && "mx-4",
          )}
        >
          <p className="text-[15px] font-medium">Nothing queued</p>
          <p className="mt-1 max-w-xs text-[13px] text-label-secondary">
            The host lines up videos here. Everyone can vote, and the one with the most votes plays next.
          </p>
        </div>
      </section>
    );
  }

  const card = (q: QueueItem, i: number) => {
    const voted = q.votes.includes(selfId);
    const canRemove = isStaff || q.addedBy === selfId;
    return (
      <li
        key={q.qid}
        className={cn(
          "group/card",
          layout === "shelf" ? "w-56 shrink-0 snap-start" : "flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-accent",
        )}
      >
        <div className={cn("relative overflow-hidden rounded-xl bg-fill", layout === "shelf" ? "aspect-video" : "aspect-video w-28 shrink-0")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={q.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
          {i === 0 && (
            <span className="glass-dark absolute top-1.5 left-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide text-white">
              NEXT
            </span>
          )}
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/40 opacity-0 transition-opacity duration-200 group-hover/card:opacity-100 group-focus-within/card:opacity-100">
            {canControl && (
              <button
                type="button"
                onClick={() => onPlayNow(q.qid)}
                aria-label={`Play ${q.title} now`}
                className="glass-dark grid size-10 place-items-center rounded-full text-white transition-transform active:scale-90"
              >
                <Play className="ml-0.5 size-4 fill-current" />
              </button>
            )}
            {canRemove && (
              <button
                type="button"
                onClick={() => onRemove(q.qid)}
                aria-label={`Remove ${q.title}`}
                className="glass-dark grid size-8 place-items-center rounded-full text-white transition-transform active:scale-90"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>
        <div className={cn("flex min-w-0 items-start gap-2", layout === "shelf" ? "mt-2" : "flex-1")}>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[13px] leading-snug font-semibold" title={q.title}>
              {q.title}
            </p>
            <p className="mt-0.5 truncate text-[12px] text-label-secondary">Added by {q.addedByName}</p>
          </div>
          <button
            type="button"
            onClick={() => onVote(q.qid)}
            aria-pressed={voted}
            aria-label={voted ? "Remove vote" : "Vote to play sooner"}
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums transition-[background-color,transform] duration-200 ease-apple active:scale-90",
              voted ? "bg-primary text-primary-foreground" : "bg-fill text-foreground hover:bg-fill-strong",
            )}
          >
            <ThumbsUp className={cn("size-3", voted && "fill-current")} /> {q.votes.length}
          </button>
        </div>
      </li>
    );
  };

  return (
    <section className={cn(layout === "list" && "flex min-h-0 flex-1 flex-col")}>
      {header}
      {layout === "shelf" ? (
        <ol className="scrollbar-none -mx-1 mt-3 flex snap-x gap-4 overflow-x-auto px-1 pb-2">{queue.map(card)}</ol>
      ) : (
        <ol className="scrollbar-thin mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-3">{queue.map(card)}</ol>
      )}
    </section>
  );
}
