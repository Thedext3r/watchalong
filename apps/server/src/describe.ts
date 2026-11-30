/**
 * Plain-English one-liners for log events, so the admin panel reads like a story
 * ("A viewer in room abc stopped responding…") instead of raw JSON.
 */
type F = Record<string, unknown>;

const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const inRoom = (f: F) => (f.room ? ` in room ${s(f.room)}` : "");

export function duration(secs: unknown): string {
  const n = Number(secs);
  if (!Number.isFinite(n)) return "";
  if (n < 60) return `${Math.round(n)}s`;
  const m = Math.floor(n / 60);
  if (m < 60) return `${m}m ${Math.round(n % 60)}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

const DISCONNECT: Record<string, string> = {
  "ping timeout": "stopped responding (phone locked, app in the background, or weak network)",
  "transport close": "closed the tab or lost internet",
  "transport error": "had a connection error",
  "server shutting down": "was disconnected because the server restarted",
  "client namespace disconnect": "left",
  "server namespace disconnect": "was disconnected by the server",
  "io client disconnect": "reconnected on purpose",
};

const who = (f: F) => (f.room ? `A viewer${inRoom(f)}` : "A visitor (not in a room)");

const TEXT: Record<string, (f: F) => string> = {
  "server.start": (f) => `Server started${f.commit ? ` (version ${s(f.commit)})` : ""}`,
  "server.stop": (f) =>
    `Server is restarting (${s(f.signal)}, usually a redeploy). ${s(f.rooms)} rooms will come back when people reconnect`,
  "server.stall": (f) => `Server froze for ${s(f.ms)}ms, so everyone may have lagged`,
  "server.heartbeat": (f) =>
    `Health check: ${s(f.rooms)} rooms, ${s(f.sockets)} connections, ${s(f.rssMb)} MB memory, slowest response ${s(f.lagMaxMs)}ms`,
  "process.uncaught_exception": (f) => `Server crashed: ${s(f.error)}. It restarts by itself`,
  "process.unhandled_rejection": (f) => `Server bug (unhandled): ${s(f.error)}`,
  "socket.connect": () => "Someone connected",
  "socket.disconnect": (f) =>
    `${who(f)} ${DISCONNECT[s(f.reason)] ?? `disconnected (${s(f.reason)})`}${f.secs !== undefined ? ` after ${duration(f.secs)}` : ""}`,
  "socket.connection_error": (f) => `A browser couldn't connect: ${s(f.message)}`,
  "socket.rate_limited": (f) => `Someone${inRoom(f)} was doing "${s(f.event)}" too fast and got slowed down`,
  "socket.bad_input": (f) => `Got a malformed "${s(f.event)}" request${inRoom(f)}`,
  "socket.rejected": (f) => `Refused "${s(f.event)}"${inRoom(f)}: ${s(f.reason)}`,
  "socket.crash": (f) => `Server bug while handling "${s(f.event)}"${inRoom(f)}: ${s(f.error)}`,
  "http.crash": (f) => `Server bug on ${s(f.method)} ${s(f.path)}: ${s(f.error)}`,
  "room.created": (f) => `Room ${s(f.room)} created (${s(f.visibility)}${f.password ? ", with password" : ""})`,
  "room.join": (f) => `${f.isNew ? "Someone joined" : "Someone rejoined"} room ${s(f.room)} as ${s(f.role)} (${s(f.online)} online)`,
  "room.restored": (f) => `Room ${s(f.room)} was brought back after a restart (by a ${f.wasHost ? "host" : "viewer"}, ${s(f.queue)} in queue)`,
  "room.host_returned": (f) => `The host got host back in room ${s(f.room)}`,
  "room.closed": (f) => `Room ${s(f.room)} closed: ${s(f.reason)}`,
  "room.create_rate_limited": () => "Someone tried to create too many rooms and was slowed down",
  "member.offline": (f) => `Someone in room ${s(f.room)} went offline. Their seat is kept for ${duration(Number(f.graceMs) / 1000)}`,
  "member.removed": (f) => `Someone ${f.reason === "kicked" ? "was removed from" : "left"} room ${s(f.room)} (${s(f.online)} online)`,
  "player.load": (f) => `Room ${s(f.room)} started a video (${s(f.video)})`,
  "admin.bad_password": () => "Wrong admin password entered",
  "admin.room_closed": (f) => `An admin closed room ${s(f.room)}: "${s(f.reason)}"`,
  "admin.kicked": (f) => `An admin removed someone from room ${s(f.room)}`,
  "admin.broadcast": (f) => `An admin messaged ${s(f.rooms)} live rooms: "${s(f.text)}"`,
  "admin.locked_out": () => "Admin login blocked after too many wrong passwords",
  "store.hydrated": (f) => (Number(f.scheduledParties) ? `Loaded ${s(f.scheduledParties)} scheduled parties from storage` : "No saved scheduled parties to load"),
  "socket.upgrade": () => "A connection switched to a faster transport",
  "store.save_failed": (f) => `Couldn't save scheduled party ${s(f.room)}: ${s(f.error)}`,
  "store.load_failed": (f) => `Couldn't load scheduled parties after a restart: ${s(f.error)}`,
  "store.delete_failed": (f) => `Couldn't delete scheduled party ${s(f.room)}: ${s(f.error)}`,
  "schedule.start_failed": (f) => `A scheduled party (${s(f.room)}) failed to start: ${s(f.error)}`,
  "schedule.announce_failed": (f) => `A scheduled party (${s(f.room)}) started, but announcing it failed: ${s(f.error)}`,
  // Reported by browsers
  "client.disconnected": (f) => `${who(f)} lost connection (${s(f.message)}). Details: ${s(f.detail)}`,
  "client.rejoin_failed": (f) => `A viewer${inRoom(f)} couldn't get back in: ${s(f.message)}`,
  "client.rejoin_gave_up": (f) => `A viewer${inRoom(f)} gave up rejoining after 8 tries`,
  "client.rejoin_restored": (f) => `A viewer brought room ${s(f.room)} back after a restart`,
  "client.rejoin_restored_after_refresh": (f) => `A viewer brought room ${s(f.room)} back after refreshing the page`,
  "client.restore_after_refresh_failed": (f) => `A viewer couldn't bring room ${s(f.room)} back after refreshing: ${s(f.message)}`,
  "client.connect_failing": (f) => `A browser keeps failing to reach the server: ${s(f.message)}`,
  "client.join_unreachable": () => "Someone pressed Join but the server didn't answer within 15s (probably waking up)",
  "client.error.window": (f) => `The page crashed in a viewer's browser: ${s(f.message)}`,
  "client.error.unhandled_rejection": (f) => `A bug in a viewer's browser: ${s(f.message)}`,
  "client.youtube.error": (f) => `YouTube wouldn't play a video${inRoom(f)} (${s(f.message)})`,
  "client.voice.mic_failed": (f) => `A viewer's microphone didn't work: ${s(f.message)}`,
  "client.voice.peer_failed": (f) => `Voice chat couldn't connect two people${inRoom(f)}`,
  "client.voice.signaling_failed": (f) => `Voice chat setup failed${inRoom(f)}: ${s(f.message)}`,
  "client.info.rejoined": (f) => `A viewer got back into room ${s(f.room)} (${s(f.detail)})`,
  "client.info.rejoin_retry": (f) => `A viewer is retrying to rejoin room ${s(f.room)}: ${s(f.message)}`,
  "client.info.resume_reconnect": (f) => `A viewer's app reconnected right away: ${s(f.message)}`,
  "client.info.join_failed": (f) => `Someone couldn't join room ${s(f.room)}: ${s(f.message)}`,
};

/** What each successful room action means, for the activity feed. */
const ACTION: Record<string, string> = {
  "room:leave": "Someone left",
  "room:start": "The host started the scheduled party",
  "room:settings": "The host changed room settings",
  "player:play": "Someone pressed play",
  "player:pause": "Someone paused",
  "player:seek": "Someone skipped to another point",
  "player:ended": "A video finished",
  "player:live": "A video turned out to be a live stream",
  "queue:add": "Someone added a video to Up Next",
  "queue:skip": "Someone skipped to the next video",
  "queue:vote": "Someone voted on Up Next",
  "queue:remove": "Someone removed a video from Up Next",
  "queue:playNow": "Someone played a video from Up Next",
  "queue:clear": "Someone cleared Up Next",
  "chat:delete": "A chat message was deleted",
  "member:kick": "Someone was removed by a host or moderator",
  "member:role": "A moderator was added or removed",
  "member:transferHost": "Host was handed to someone else",
  "member:grant": "Someone's permissions changed",
  "member:chatMute": "Someone was muted or unmuted in chat",
  "voice:join": "Someone joined voice",
  "voice:leave": "Someone left voice",
  "voice:mute": "Someone muted or unmuted their mic",
  "voice:hand": "Someone raised or lowered their hand",
};

export function describe(event: string, f: F): string {
  const fn = TEXT[event];
  if (fn) {
    try {
      return fn(f);
    } catch {
      /* fall through */
    }
  }
  if (event === "socket.event") return `${ACTION[s(f.event)] ?? `Did "${s(f.event)}"`}${inRoom(f)}`;
  return [event.replace(/[._]/g, " "), s(f.message ?? f.reason ?? f.error)].filter(Boolean).join(": ");
}
