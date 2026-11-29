import type { FloatingReaction } from "@/hooks/use-room";

/** Emoji that float up over the video when someone reacts. */
export function ReactionsOverlay({ reactions }: { reactions: FloatingReaction[] }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden>
      {reactions.map((r) => (
        <div
          key={r.id}
          className="animate-float-up absolute bottom-16 flex flex-col items-center"
          style={{ left: `${r.x}%` }}
        >
          <span className="text-4xl drop-shadow-lg">{r.emoji}</span>
          {r.name && (
            <span className="mt-0.5 rounded-full bg-black/60 px-1.5 py-px text-[10px] font-medium text-white">
              {r.name}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
