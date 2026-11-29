import { cn } from "@/lib/utils";

/** Little animated sound bars shown next to whoever is talking. */
export function SpeakingBars({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex h-3 items-end gap-[2px]", className)}>
      {[0, 0.18, 0.36].map((d) => (
        <span
          key={d}
          className="h-full w-[3px] origin-bottom rounded-full bg-current motion-safe:animate-[eq-bar_0.7s_ease-in-out_infinite]"
          style={{ animationDelay: `${d}s` }}
        />
      ))}
    </span>
  );
}

/** "Sam is talking", "Sam and Leo are talking", "Sam, Leo and 2 others are talking". */
export function talkingLabel(names: string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return names[0] === "You" ? "You're talking" : `${names[0]} is talking`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are talking`;
  const rest = names.length - 2;
  return `${names[0]}, ${names[1]} and ${rest} ${rest === 1 ? "other" : "others"} are talking`;
}
