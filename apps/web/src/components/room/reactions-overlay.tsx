import type { FloatingReaction } from "@/hooks/use-room";

/**
 * Emoji that float up a narrow lane along the right edge of the video, like
 * Instagram Live or FaceTime reactions, so they never cover the action. They
 * start above the control bar.
 */
export function ReactionsOverlay({ reactions }: { reactions: FloatingReaction[] }) {
  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 z-20 w-28 overflow-hidden sm:w-36" aria-hidden>
      {reactions.map((r) => (
        <div
          key={r.id}
          className="animate-float-up absolute bottom-20 flex flex-col items-center sm:bottom-24"
          style={{ right: 12 + r.x, ["--sway" as string]: `${r.sway}px` }}
        >
          <span className="text-xl opacity-80 drop-shadow-lg sm:text-2xl">{r.emoji}</span>
          {r.name && (
            <span className="mt-0.5 max-w-20 truncate rounded-full bg-black/60 px-1.5 py-px text-[10px] font-medium text-white">
              {r.name}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
