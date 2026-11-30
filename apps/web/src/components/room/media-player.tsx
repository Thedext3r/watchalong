"use client";

import { providerOf } from "@watchalong/shared";
import { DrivePlayer } from "./drive-player";
import { KickPlayer, TwitchPlayer } from "./stream-players";
import { YouTubePlayer, type PlayerProps } from "./youtube-player";

/** Picks the right player for the current video's platform. */
export function MediaPlayer(props: PlayerProps) {
  const v = props.playback.video;
  const provider = v ? providerOf(v) : "youtube";
  // Keyed by video so each new stream gets a fresh embed.
  const key = v ? `${provider}:${v.videoId}:${props.playback.loadId}` : "none";
  if (provider === "twitch") return <TwitchPlayer key={key} {...props} />;
  if (provider === "kick") return <KickPlayer key={key} {...props} />;
  if (provider === "gdrive") return <DrivePlayer key={key} {...props} />;
  return <YouTubePlayer {...props} />;
}
