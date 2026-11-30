# Syncd

A free watch-party platform for YouTube videos and live streams, Google Drive clips, and Twitch & Kick channels: esports finals, premieres, launch events, music drops and more. Create a room, share the link, and everyone sees the same moment, with a shared queue, voice and live chat, and reactions. It's free and needs no sign-up.

Created by Ayoghee.

## Features

- **Multi-platform playback.** Paste links from **YouTube** (videos & live streams), **Google Drive** (publicly shared video clips via an HTTP Range streaming proxy with automatic embed fallback), **Twitch**, or **Kick** channels.
- **Synced playback & host-only speed/captions.** Play, pause and seek are relayed through the server. Every client estimates its clock offset from the server's and corrects drift, so viewers stay on the same frame while live streams stay at the live edge. Only the **host** can change playback speed (`1x`, `1.5x`, `2x`) and toggle captions, synced across the room.
- **Shared queue.** Anyone allowed to control playback can add videos, everyone can upvote, and the most-voted video plays next. When a video ends the next one starts on its own, and the server makes sure that happens exactly once.
- **Chat, tapbacks & reactions.** iMessage-style bubbles with replies (tap a quote to jump to the original), Tapback reactions on messages, typing bubbles, @-mention highlights, compact floating emoji reactions, deleting your own messages, and slash commands (`/me`, `/shrug`, `/play`, `/queue`, `/skip`, `/help`).
- **Voice chat.** Join with one click. The host picks who can talk: everyone, or only speakers. Listeners can raise a hand, and the host or a moderator can let them speak. Speaking rings and animated bars show who's talking. Audio goes directly between browsers over WebRTC, and the server only relays connection setup, so voice costs nothing to run. Up to 12 people can be in voice at once.
- **Roles.** Host, Moderator and Viewer, plus two roles the host can add to anyone: **Chat Moderator** (deletes messages, mutes people in chat) and **Speaker** (can talk in voice). Moderators control playback, hand out Speaker and remove viewers. By default only the host and moderators can add videos or control playback (everyone can still vote on Up Next); the host can open that up to everyone. The host can also transfer host, and remove people (who are then banned from that room). If the host leaves, a moderator or the longest-present viewer takes over.
- **Rooms, sharing & restart recovery.** Rooms can be public (listed under "Live now") or private, with an optional password. You can invite by link, QR code or 6-character room code. Reconnecting within 20s keeps your seat and role, and rooms automatically restore under the same link if the server restarts.
- **Scheduled watch parties.** Pick a start time (and optionally the video or stream) when creating a room. Until then the room is a lobby with a live countdown, chat, voice and Up Next. At the start time it goes live for everyone at once, and late arrivals join in progress. Public parties are listed under "Coming up" on the home page with Add to Calendar (Apple, Outlook, Google). The host can also start early.
- **Hidden admin panel (`/admin`).** Password-protected dashboard (`ADMIN_PASSWORD` on the server) showing live/scheduled/idle room counts, room codes, member counts, a Natural Earth **Live World Traffic Map** with region/city breakdown, and server **Error Logs**.
- **Apple-style UI.** SF Pro, frosted-glass bars, iOS segmented controls and switches, inset grouped settings, an Apple TV-style player with skip-10-seconds, HD quality badge, host-only speed & captions controls, and light and dark themes. YouTube's own pause and end screens are hidden behind a frosted overlay. Keyboard shortcuts on the player: `k`/space, `f`, `m`, `←`/`→`.

## Architecture

```
apps/web        Next.js 16 (App Router, Cache Components) + Tailwind v4 + shadcn/ui
apps/server     Node + Socket.IO realtime server with a small REST API, in-memory rooms
packages/shared Protocol types, event contracts and helpers used by both
```

- The **web app** is stateless and deploys to Vercel's free Hobby plan.
- The **server** is the single source of truth for each room: members, roles, queue, playback and recent chat. Playback is stored as `{ playing, position, updatedAt }` on the server clock, so any client can work out where the video should be right now.
- Video titles come from YouTube's keyless oEmbed endpoint, so there's no API key and no cost.
- The server validates every event with zod. It rate-limits chat, reactions, playback and room creation, hashes room passwords with scrypt, and only allows CORS from `CLIENT_ORIGIN`.

## Local development

Requires Node 20.18 or newer.

```bash
npm install
npm run dev          # server on :4000, web on :3000
```

Other scripts: `npm run build`, `npm run typecheck`, `npm run lint`, and `npm test --workspace=@watchalong/server`.

## Deploying for free

1. **Server → Render.** Create a new Blueprint from this repo; it picks up `render.yaml`. Set `CLIENT_ORIGIN` to your web URL. (Koyeb's free instance works too: build with `npm ci && npm run build --workspace=@watchalong/server`, start with `npm start --workspace=@watchalong/server`.)
2. **Web → Vercel.** Import the repo, set the root directory to `apps/web`, and add `NEXT_PUBLIC_SERVER_URL=https://<your-render-service>.onrender.com`.
3. **Keep scheduled parties through restarts (recommended).** The free Render instance sleeps after about 15 idle minutes and forgets everything in memory, including scheduled parties. Create a free database at [upstash.com](https://upstash.com) (Redis, no card needed), copy its REST URL and token, and add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to the server's environment on Render. `/health` then reports `"durable": true`. Only scheduled parties are stored; instant rooms stay in memory.
4. **Voice (optional).** Voice works out of the box with Google's free STUN servers. A small share of people behind strict networks (some offices, some mobile carriers) need a TURN relay. To support them, add `NEXT_PUBLIC_ICE_SERVERS` to the web app with a JSON list of servers, for example from Metered's free Open Relay tier.

Render's free instances sleep after about 15 minutes idle. The first visitor afterwards waits roughly 30 seconds while it wakes; the web app retries automatically and says so. Rooms live in memory, so a restart or redeploy clears them.

## Scaling further

The free setup is one server process, comfortable for many small rooms. When you outgrow it:

1. Move room state into Redis (Upstash has a free tier), behind the `RoomManager` interface.
2. Add `@socket.io/redis-adapter` so several server instances share broadcasts, and enable sticky sessions.
3. Optionally add accounts (Auth.js or Supabase) for saved rooms, friends and history.

## Roadmap ideas

- Persistent rooms with custom URLs (`/r/finals-crew`) and push reminders before scheduled parties
- YouTube search in the queue (YouTube Data API, free quota) and playlist import
- "Ready check" before starting, and countdown timers
- Larger voice rooms through a free-tier SFU (LiveKit Cloud) instead of the mesh
- Other sources: Vimeo, direct MP4 and HLS links
- Polls, timestamped chat ("jump to 12:34"), and per-video comment replays
- Moderation: slow mode, word filters, mute, and an audit log for hosts
- PWA install, push notifications when friends start watching, and an embeddable widget
