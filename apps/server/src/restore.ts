import { LIMITS, parseMediaUrl, type RestoreVideo, type VideoInfo } from "@watchalong/shared";
import { z } from "zod";
import { cleanText } from "./util.js";

const video = z.object({
  provider: z.enum(["youtube", "twitch", "kick", "gdrive"]).optional(),
  videoId: z.string().min(1).max(64),
  title: z.string().max(300),
  author: z.string().max(200),
});

export const restoreSchema = z.object({
  name: z.string().max(200),
  visibility: z.enum(["public", "private"]),
  hasPassword: z.boolean(),
  controls: z.enum(["everyone", "staff"]),
  voice: z.enum(["everyone", "speakers"]),
  wasHost: z.boolean(),
  role: z.enum(["host", "mod", "viewer"]),
  owner: z.string().regex(/^[0-9a-f]{32}$/).nullable(),
  scheduledAt: z.number().finite().nullable(),
  startedAt: z.number().finite().nullable(),
  scheduledVideo: video.nullable(),
  video: video.nullable(),
  live: z.boolean(),
  playing: z.boolean(),
  position: z.number().finite(),
  queue: z.array(video).max(LIMITS.queueMax),
});

const LINK: Record<string, (id: string) => string> = {
  youtube: (id) => `https://youtu.be/${id}`,
  twitch: (id) => `https://twitch.tv/${id}`,
  kick: (id) => `https://kick.com/${id}`,
  gdrive: (id) => `https://drive.google.com/file/d/${id}/view`,
};

/**
 * Rebuild a remembered video on the server. The id must parse as a real link for its
 * platform, and the thumbnail is derived from it, so a client can't inject URLs.
 */
export function rebuildVideo(v: RestoreVideo): VideoInfo | null {
  const provider = v.provider ?? "youtube";
  const ref = parseMediaUrl(LINK[provider](v.videoId));
  if (!ref || ref.provider !== provider || ref.id !== v.videoId) return null;
  const title = cleanText(v.title, 200) || v.videoId;
  const author = cleanText(v.author, 100);
  if (provider === "youtube") return { videoId: ref.id, title, author, thumbnail: `https://i.ytimg.com/vi/${ref.id}/hqdefault.jpg` };
  if (provider === "gdrive") {
    return {
      provider,
      videoId: ref.id,
      title,
      author: author || "Google Drive",
      thumbnail: `https://drive.google.com/thumbnail?id=${ref.id}&sz=w640`,
    };
  }
  if (provider === "twitch") {
    return {
      provider,
      videoId: ref.id,
      title,
      author,
      thumbnail: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${ref.id}-640x360.jpg`,
      live: true,
    };
  }
  return { provider, videoId: ref.id, title, author, thumbnail: "", live: true };
}
