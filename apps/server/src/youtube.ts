import type { MediaRef, VideoInfo } from "@watchalong/shared";

const cache = new Map<string, VideoInfo>();
const CACHE_MAX = 1000;

export class VideoError extends Error {}

export const BAD_LINK = "Paste a YouTube, Google Drive, Twitch, or Kick link.";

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

async function fetchDriveInfo(fileId: string): Promise<VideoInfo> {
  const key = `gdrive:${fileId}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const fallback: VideoInfo = {
    provider: "gdrive",
    videoId: fileId,
    title: "Google Drive clip",
    author: "Google Drive",
    thumbnail: `https://drive.google.com/thumbnail?id=${fileId}&sz=w640`,
  };

  let info = fallback;
  try {
    const res = await fetch(`https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 404) throw new VideoError("That Google Drive file doesn't exist.");
    if (res.status === 401 || res.status === 403) {
      throw new VideoError("Make sure the Google Drive file is shared as \"Anyone with the link\".");
    }
    if (res.ok) {
      const html = await res.text();
      const m = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
      const rawTitle = m?.[1]?.replace(/\s*-\s*Google Drive\s*$/i, "").trim();
      if (rawTitle) {
        info = { ...fallback, title: rawTitle.slice(0, 200) };
      }
    }
  } catch (e) {
    if (e instanceof VideoError) throw e;
    return fallback;
  }

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, info);
  return info;
}

/**
 * Build VideoInfo for any supported link. Twitch and Kick have no keyless metadata
 * API, so their titles come from the channel name.
 */
export async function fetchMediaInfo(ref: MediaRef): Promise<VideoInfo> {
  if (ref.provider === "youtube") return fetchVideoInfo(ref.id);
  if (ref.provider === "gdrive") return fetchDriveInfo(ref.id);
  if (ref.provider === "twitch") {
    return {
      provider: "twitch",
      videoId: ref.id,
      title: `${ref.id} on Twitch`,
      author: ref.id,
      // Twitch's public preview image; shows a placeholder when the channel is offline.
      thumbnail: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${ref.id}-640x360.jpg`,
      live: true,
    };
  }
  return { provider: "kick", videoId: ref.id, title: `${ref.id} on Kick`, author: ref.id, thumbnail: "", live: true };
}
