import type { VideoInfo } from "@watchalong/shared";

const cache = new Map<string, VideoInfo>();
const CACHE_MAX = 1000;

export class VideoError extends Error {}

/**
 * Look up title/author via YouTube's free, keyless oEmbed endpoint.
 * Throws VideoError when YouTube says the video is missing or not embeddable;
 * falls back to a generic title on network trouble so the room keeps working.
 */
export async function fetchVideoInfo(videoId: string): Promise<VideoInfo> {
  const hit = cache.get(videoId);
  if (hit) return hit;

  const fallback: VideoInfo = {
    videoId,
    title: "YouTube video",
    author: "",
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };

  let info = fallback;
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`,
    )}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (res.status === 401 || res.status === 403) throw new VideoError("That video doesn't allow embedding.");
    if (res.status === 400 || res.status === 404) throw new VideoError("That video doesn't exist or is private.");
    if (res.ok) {
      const j = (await res.json()) as { title?: string; author_name?: string };
      info = {
        ...fallback,
        title: (j.title || fallback.title).slice(0, 200),
        author: (j.author_name || "").slice(0, 100),
      };
    }
  } catch (e) {
    if (e instanceof VideoError) throw e;
    return fallback; // network failure: don't cache
  }

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(videoId, info);
  return info;
}
