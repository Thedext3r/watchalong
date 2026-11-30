import { PROVIDER_NAME, providerOf, type Provider, type VideoInfo } from "@watchalong/shared";
import { cn } from "@/lib/utils";

const BRAND: Record<Exclude<Provider, "youtube">, { bg: string; fg: string }> = {
  twitch: { bg: "bg-[linear-gradient(135deg,#9146ff,#5c16c5)]", fg: "text-white" },
  kick: { bg: "bg-[radial-gradient(circle_at_30%_20%,#1f2a1a,#0b0e0a_70%)]", fg: "text-[#53fc18]" },
  gdrive: { bg: "bg-[linear-gradient(135deg,#1a73e8,#0f9d58)]", fg: "text-white" },
};

/** Small "Twitch" / "Kick" / "Drive" tag for non-YouTube videos. */
export function ProviderTag({ video, className }: { video: VideoInfo; className?: string }) {
  const p = providerOf(video);
  if (p === "youtube") return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide",
        p === "twitch"
          ? "bg-[#9146ff] text-white"
          : p === "gdrive"
            ? "bg-[#1a73e8] text-white"
            : "bg-[#53fc18] text-black",
        className,
      )}
    >
      {PROVIDER_NAME[p]}
      {p !== "gdrive" && <span className="opacity-70">BETA</span>}
    </span>
  );
}

/**
 * A video's thumbnail. Kick and Twitch past broadcasts have no public thumbnail,
 * so those get a branded card with the channel name instead.
 */
export function VideoThumb({ video, className, lazy = true }: { video: VideoInfo; className?: string; lazy?: boolean }) {
  const p = providerOf(video);
  return (
    <div className={cn("relative size-full overflow-hidden", className)}>
      {video.thumbnail ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={video.thumbnail} alt="" loading={lazy ? "lazy" : undefined} className="size-full object-cover" />
      ) : p !== "youtube" ? (
        <div className={cn("grid size-full place-items-center p-3 text-center", BRAND[p].bg)}>
          <div className={BRAND[p].fg}>
            <p className="text-[11px] font-bold tracking-[0.2em] uppercase opacity-80">{PROVIDER_NAME[p]}</p>
            <p className="mt-0.5 line-clamp-1 text-lg font-semibold">{video.author || video.title}</p>
          </div>
        </div>
      ) : (
        <div className="size-full bg-fill" />
      )}
      <ProviderTag video={video} className="absolute right-1.5 bottom-1.5" />
    </div>
  );
}
