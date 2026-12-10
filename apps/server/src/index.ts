import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { LIMITS, ROOM_CODE_RE, SCHEDULE_MAX_DAYS, parseMediaUrl, providerOf } from "@watchalong/shared";
import { Server } from "socket.io";
import { z } from "zod";
import { registerHandlers, type IO } from "./handlers.js";
import { RoomManager } from "./manager.js";
import { RoomError } from "./room.js";
import { createStore } from "./store.js";
import { getActiveDriveStreams, handleDriveStream } from "./drive.js";
import { errorLogs } from "./error-log.js";
import { roomHistory } from "./history.js";
import { deviceProblem, insightsSnapshot, loadRestarts, recordHealth, recordRestart } from "./insights.js";
import { ipTag, logError, logInfo, logWarn, recentEvents } from "./log.js";
import { moderation } from "./moderation.js";
import { userReports } from "./reports.js";
import { TrafficTracker } from "./traffic.js";
import { RateLimiter, cleanText } from "./util.js";
import { BAD_LINK, VideoError, fetchMediaInfo } from "./youtube.js";

const PORT = Number(process.env.PORT) || 4000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === "production" ? "" : "ayoghee");
/** Comma-separated list of allowed web origins, e.g. https://watchalong.vercel.app */
const ORIGINS = (process.env.CLIENT_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const store = createStore();
const traffic = new TrafficTracker();
const rooms = new RoomManager({
  maxRooms: Number(process.env.MAX_ROOMS) || 500,
  emptyTtlMs: 60_000,
  store,
});
const createLimiter = new RateLimiter(5, 5 / 60);
const clientLogLimiter = new RateLimiter(20, 0.2);
const roomLookupLimiter = new RateLimiter(30, 1);
/** Slows down password guessing on the admin panel: 10 tries, then one a minute. */
const adminLimiter = new RateLimiter(10, 1 / 60);

// Crashes and stray promise errors: log them with as much context as possible.
process.on("uncaughtException", (e) => {
  logError("process.uncaught_exception", { uptime: Math.round(process.uptime()) }, e);
  void recordRestart({ at: Date.now(), kind: "crash", detail: e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200) });
  // State may be corrupt after an uncaught exception; exit so Render restarts cleanly.
  setTimeout(() => process.exit(1), 500).unref();
});
process.on("unhandledRejection", (e) => logError("process.unhandled_rejection", {}, e));
process.on("warning", (w) => logWarn("process.warning", { name: w.name }, w));

const clientLogSchema = z.object({
  kind: z.string().max(60),
  message: z.string().max(1000),
  detail: z.string().max(4000).optional(),
  room: z.string().max(32).optional(),
  page: z.string().max(200).optional(),
  ua: z.string().max(300).optional(),
});

const createSchema = z.object({
  name: z.string().max(200),
  visibility: z.enum(["public", "private"]),
  password: z.string().max(LIMITS.passwordMax).optional(),
  /** The creator's secret client key, so they always get host in their own room. */
  ownerKey: z.string().regex(/^[\w-]{16,64}$/).optional(),
  scheduledAt: z.number().int().optional(),
  videoUrl: z.string().max(500).optional(),
});

function corsHeaders(req: IncomingMessage): Record<string, string> {
  const origin = req.headers.origin;
  if (!origin || !ORIGINS.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,X-Admin-Password",
    Vary: "Origin",
  };
}

function send(req: IncomingMessage, res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    ...corsHeaders(req),
  });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage, maxBytes = 4096): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > maxBytes) throw new RoomError("Request too large.");
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new RoomError("Invalid JSON.");
  }
}

function extractIp(headers: IncomingMessage["headers"], remoteAddress?: string): string {
  const cf = headers["cf-connecting-ip"];
  const cfIp = (Array.isArray(cf) ? cf[0] : cf)?.trim();
  if (cfIp) return cfIp.replace(/^::ffff:/, "");
  const fwd = headers["x-forwarded-for"];
  const rawFwd = Array.isArray(fwd) ? fwd[0] : fwd;
  if (rawFwd) {
    const parts = rawFwd.split(",").map((s) => s.trim()).filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last.replace(/^::ffff:/, "");
  }
  return (remoteAddress || "unknown").replace(/^::ffff:/, "");
}

function clientIp(req: IncomingMessage) {
  return extractIp(req.headers, req.socket.remoteAddress);
}

function checkAdminPassword(req: IncomingMessage): boolean {
  if (!ADMIN_PASSWORD) return false;
  const raw = req.headers["x-admin-password"];
  const provided = Array.isArray(raw) ? raw[0] : raw;
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(ADMIN_PASSWORD, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Check the admin password, counting only wrong guesses. After 10 wrong guesses the
 * network is refused (even with the right password) until a guess is allowed again.
 */
function adminAllowed(req: IncomingMessage): boolean {
  const ip = clientIp(req);
  if (!adminLimiter.canTake(ip)) {
    logWarn("admin.locked_out", { ip: ipTag(ip) });
    return false;
  }
  if (checkAdminPassword(req)) return true;
  adminLimiter.take(ip);
  logWarn("admin.bad_password", { ip: ipTag(ip) });
  return false;
}

const http = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  // Socket.IO handles its own path.
  if (url.pathname.startsWith("/socket.io")) return;

  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders(req));
      return res.end();
    }
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return send(req, res, 200, {
        ok: true,
        rooms: rooms.size,
        durable: rooms.durable,
        uptime: Math.round(process.uptime()),
      });
    }
    // Problems seen in browsers (disconnects, failed rejoins, crashes, player errors).
    if (req.method === "POST" && url.pathname === "/api/client-log") {
      const ip = clientIp(req);
      if (!clientLogLimiter.take(ip)) return send(req, res, 429, { error: "Too many reports." });
      const body = clientLogSchema.safeParse(await readJson(req, 8192));
      if (!body.success) return send(req, res, 400, { error: "Invalid report." });
      const { kind, message, ...rest } = body.data;
      const level = kind.startsWith("info.") ? "info" : kind.startsWith("error.") ? "error" : "warn";
      (level === "info" ? logInfo : level === "error" ? logError : logWarn)(`client.${kind}`, { ip: ipTag(ip), message, ...rest });
      if (level !== "info" && kind !== "disconnected") deviceProblem(body.data.ua);
      return send(req, res, 204, null);
    }
    if (req.method === "GET" && url.pathname === "/api/rooms") {
      traffic.recordHttpHit(clientIp(req));
      return send(req, res, 200, { rooms: rooms.listPublic(), upcoming: rooms.listUpcoming() });
    }
    if (req.method === "GET" && url.pathname === "/api/admin/stats") {
      if (!adminAllowed(req)) {
        return send(req, res, 401, { error: "Invalid admin password." });
      }
      const allRooms = [...rooms.all()]
        .map((r) => ({
          ...r.summary(),
          upcoming: r.upcoming,
          startedAt: r.startedAt,
        }))
        .sort((a, b) => b.memberCount - a.memberCount || b.createdAt - a.createdAt);
      const liveRooms = allRooms.filter((r) => !r.upcoming && r.memberCount > 0).length;
      const upcomingRooms = allRooms.filter((r) => r.upcoming).length;
      const totalMembersOnline = allRooms.reduce((sum, r) => sum + r.memberCount, 0);
      const trafficSummary = traffic.getSummary();
      const platforms = { youtube: 0, gdrive: 0, twitch: 0, kick: 0 };
      let activeVoiceRooms = 0;
      let totalVoiceParticipants = 0;
      for (const rm of rooms.all()) {
        const pb = rm.playbackView();
        if (pb.video) {
          platforms[providerOf(pb.video)] += 1;
        }
        for (const q of rm.queueView()) {
          platforms[providerOf(q)] += 1;
        }
        const voiceCount = rm.publicMembers().filter((m) => m.inVoice).length;
        if (voiceCount > 0) {
          activeVoiceRooms += 1;
          totalVoiceParticipants += voiceCount;
        }
      }
      const mem = process.memoryUsage();
      const redisLatencyMs = store.ping ? await store.ping() : null;
      return send(req, res, 200, {
        serverTime: Date.now(),
        uptime: Math.round(process.uptime()),
        durable: rooms.durable,
        totals: {
          liveRooms,
          upcomingRooms,
          totalRooms: allRooms.length,
          totalMembersOnline,
          activeConnections: trafficSummary.activeSockets,
        },
        rooms: allRooms.map((r) => ({ ...r, members: admin.members(r.id) })),
        insights: insightsSnapshot(),
        traffic: trafficSummary,
        errors: errorLogs.list(),
        events: recentEvents().slice(0, 300),
        memory: { rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576) },
        breakdown: {
          platforms,
          voice: { activeVoiceRooms, totalVoiceParticipants },
        },
        resources: {
          rssMb: Math.round(mem.rss / 1048576),
          heapUsedMb: Math.round(mem.heapUsed / 1048576),
          heapTotalMb: Math.round(mem.heapTotal / 1048576),
          activeDriveStreams: getActiveDriveStreams(),
          redisLatencyMs,
        },
        moderation: moderation.snapshot(),
        analytics: roomHistory.snapshot(),
        reports: userReports.list(),
      });
    }
    if (req.method === "POST" && url.pathname === "/api/admin/errors/clear") {
      if (!adminAllowed(req)) return send(req, res, 401, { error: "Invalid admin password." });
      errorLogs.clear();
      return send(req, res, 200, { ok: true });
    }
    const resolveReport = url.pathname.match(/^\/api\/admin\/reports\/([a-z0-9-]+)\/resolve$/i);
    if (req.method === "POST" && resolveReport) {
      if (!adminAllowed(req)) return send(req, res, 401, { error: "Invalid admin password." });
      const body = z.object({ resolved: z.boolean().optional() }).safeParse(await readJson(req));
      const resolved = body.success && body.data.resolved !== undefined ? body.data.resolved : true;
      userReports.resolve(resolveReport[1], resolved);
      return send(req, res, 200, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/admin/reports/clear") {
      if (!adminAllowed(req)) return send(req, res, 401, { error: "Invalid admin password." });
      userReports.clear();
      return send(req, res, 200, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/reports") {
      const reqIp = clientIp(req).replace(/^::ffff:/, "");
      if (moderation.isBanned(reqIp)) return send(req, res, 403, { error: "Access temporarily restricted." });
      if (!clientLogLimiter.take(reqIp)) return send(req, res, 429, { error: "Too many reports. Wait a moment." });
      const body = z
        .object({
          roomId: z.string().max(24).optional(),
          roomName: z.string().max(64).optional(),
          reporterName: z.string().max(32).optional(),
          message: z.string().min(3).max(500),
        })
        .safeParse(await readJson(req, 4096));
      if (!body.success) return send(req, res, 400, { error: "Write a short description (at least 3 characters)." });
      const rid = cleanText(body.data.roomId ?? "", 24);
      const rname = rooms.get(rid)?.name || cleanText(body.data.roomName ?? "", 64) || "Unknown room";
      const rnameClean = cleanText(body.data.reporterName ?? "", 32) || "Anonymous";
      const msgClean = cleanText(body.data.message, 500);
      if (msgClean.length < 3) return send(req, res, 400, { error: "Write a short description (at least 3 characters)." });
      const report = userReports.add({
        roomId: rid || "home",
        roomName: rname,
        reporterName: rnameClean,
        message: msgClean,
        ip: reqIp,
      });
      logWarn("user.report", { room: report.roomId, reporter: report.reporterName, ip: ipTag(reqIp) });
      return send(req, res, 201, { ok: true, id: report.id });
    }
    const driveMatch = url.pathname.match(/^\/api\/drive\/([^/]+)$/);
    if (req.method === "GET" && driveMatch) {
      return await handleDriveStream(driveMatch[1], req, res, corsHeaders(req));
    }
    // ----- admin actions -----
    const inspectRoom = url.pathname.match(/^\/api\/admin\/rooms\/([a-z0-9]{4,16})$/);
    if (req.method === "GET" && inspectRoom) {
      if (!adminAllowed(req)) return send(req, res, 401, { error: "Invalid admin password." });
      const r = rooms.get(inspectRoom[1]);
      if (!r) return send(req, res, 404, { error: "Room not found." });
      return send(req, res, 200, {
        room: r.summary(),
        members: admin.members(r.id),
        queue: r.queueView(),
        messages: r.recentMessagesView(50),
        playback: r.playbackView(),
      });
    }
    const adminRoom = url.pathname.match(/^\/api\/admin\/rooms\/([a-z0-9]{4,16})\/(close|kick|clear-queue)$/);
    if (req.method === "POST" && adminRoom) {
      if (!adminAllowed(req)) return send(req, res, 401, { error: "Invalid admin password." });
      const body = z
        .object({ reason: z.string().max(200).optional(), memberId: z.string().max(32).optional() })
        .safeParse(await readJson(req));
      if (!body.success) return send(req, res, 400, { error: "Invalid request." });
      if (adminRoom[2] === "close") {
        admin.closeRoom(adminRoom[1], cleanText(body.data.reason ?? "", 200) || "This room was closed by the Syncd team.");
        roomHistory.recordRoomClosed(adminRoom[1]);
      } else if (adminRoom[2] === "clear-queue") {
        const r = rooms.get(adminRoom[1]);
        if (!r) return send(req, res, 404, { error: "Room not found." });
        r.adminClearQueue();
        io.to(r.id).emit("room:queue", []);
      } else {
        if (!body.data.memberId) return send(req, res, 400, { error: "Pick someone to remove." });
        admin.kick(adminRoom[1], body.data.memberId);
      }
      return send(req, res, 200, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/admin/moderation/ban") {
      if (!adminAllowed(req)) return send(req, res, 401, { error: "Invalid admin password." });
      const body = z
        .object({
          ip: z.string().min(3).max(64),
          reason: z.string().max(200).optional(),
          durationMinutes: z.number().int().positive().nullable().optional(),
        })
        .safeParse(await readJson(req));
      if (!body.success) return send(req, res, 400, { error: "Invalid ban request." });
      const ban = moderation.ban(body.data.ip, body.data.reason, body.data.durationMinutes);
      logWarn("admin.ip_banned", { ip: ipTag(ban.ip), reason: ban.reason, durationMinutes: body.data.durationMinutes ?? null });
      return send(req, res, 200, { ok: true, ban });
    }
    if (req.method === "POST" && url.pathname === "/api/admin/moderation/unban") {
      if (!adminAllowed(req)) return send(req, res, 401, { error: "Invalid admin password." });
      const body = z.object({ ip: z.string().min(3).max(64) }).safeParse(await readJson(req));
      if (!body.success) return send(req, res, 400, { error: "Invalid IP." });
      moderation.unban(body.data.ip);
      return send(req, res, 200, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/admin/moderation/maintenance") {
      if (!adminAllowed(req)) return send(req, res, 401, { error: "Invalid admin password." });
      const body = z.object({ enabled: z.boolean() }).safeParse(await readJson(req));
      if (!body.success) return send(req, res, 400, { error: "Invalid request." });
      moderation.setMaintenanceMode(body.data.enabled);
      logWarn("admin.maintenance", { enabled: body.data.enabled });
      return send(req, res, 200, { ok: true, maintenanceMode: moderation.maintenanceMode });
    }
    if (req.method === "POST" && url.pathname === "/api/admin/broadcast") {
      if (!adminAllowed(req)) return send(req, res, 401, { error: "Invalid admin password." });
      const body = z.object({ text: z.string().min(1).max(300) }).safeParse(await readJson(req));
      const text = body.success ? cleanText(body.data.text, 300) : "";
      if (!text) return send(req, res, 400, { error: "Write a message first." });
      return send(req, res, 200, { ok: true, rooms: admin.broadcast(text) });
    }
    const m = url.pathname.match(/^\/api\/rooms\/([^/]+)$/);
    if (req.method === "GET" && m) {
      const reqIp = clientIp(req);
      if (!roomLookupLimiter.take(reqIp)) return send(req, res, 429, { error: "Too many requests." });
      traffic.recordHttpHit(reqIp);
      const room = ROOM_CODE_RE.test(m[1]) ? rooms.get(m[1]) : undefined;
      return room ? send(req, res, 200, { room: room.summary() }) : send(req, res, 404, { error: "Room not found." });
    }
    if (req.method === "POST" && url.pathname === "/api/rooms") {
      const reqIp = clientIp(req);
      if (moderation.isBanned(reqIp)) return send(req, res, 403, { error: "Access temporarily restricted." });
      if (moderation.maintenanceMode) return send(req, res, 503, { error: "Server is in maintenance mode. Please try again shortly." });
      if (!createLimiter.take(reqIp)) {
        logWarn("room.create_rate_limited", { ip: ipTag(reqIp) });
        return send(req, res, 429, { error: "Too many rooms created. Wait a minute." });
      }
      const body = createSchema.safeParse(await readJson(req));
      if (!body.success) return send(req, res, 400, { error: "Invalid room details." });
      const { scheduledAt, videoUrl } = body.data;
      if (scheduledAt !== undefined) {
        const now = Date.now();
        if (scheduledAt < now + 60_000) return send(req, res, 400, { error: "Pick a start time at least a minute from now." });
        if (scheduledAt > now + SCHEDULE_MAX_DAYS * 86400_000)
          return send(req, res, 400, { error: `Parties can be scheduled up to ${SCHEDULE_MAX_DAYS} days ahead.` });
      }
      let scheduledVideo = null;
      if (videoUrl) {
        const ref = parseMediaUrl(videoUrl);
        if (!ref) return send(req, res, 400, { error: BAD_LINK });
        try {
          scheduledVideo = await fetchMediaInfo(ref);
        } catch (e) {
          if (e instanceof VideoError) return send(req, res, 400, { error: e.message });
          throw e;
        }
      }
      const room = await rooms.create({
        name: cleanText(body.data.name, LIMITS.roomNameMax),
        visibility: body.data.visibility,
        password: body.data.password || undefined,
        ownerKey: body.data.ownerKey,
        scheduledAt,
        scheduledVideo,
      });
      logInfo("room.created", {
        room: room.id,
        visibility: room.visibility,
        password: !!room.passwordHash,
        scheduled: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        ip: ipTag(clientIp(req)),
        rooms: rooms.size,
      });
      roomHistory.recordRoomCreated({
        id: room.id,
        name: room.name,
        visibility: room.visibility,
        hasPassword: !!room.passwordHash,
        region: "Resolving…",
        countryCode: "??",
        createdAt: room.createdAt,
      });
      void traffic.resolveIpGeo(reqIp).then((geo) => {
        const label = geo.isLocal
          ? "Localhost"
          : [geo.city, geo.country].filter((s) => s && s !== "Unknown").join(", ") || "Unknown";
        roomHistory.updateRoomRegion(room.id, label, geo.countryCode || "??");
      });
      return send(req, res, 201, { id: room.id });
    }
    send(req, res, 404, { error: "Not found." });
  } catch (e) {
    if (e instanceof RoomError) {
      logInfo("http.rejected", { method: req.method, path: url.pathname, reason: e.message });
      return send(req, res, 400, { error: e.message });
    }
    logError("http.crash", { method: req.method, path: url.pathname }, e);
    send(req, res, 500, { error: "Server error." });
  }
});

const io: IO = new Server(http, {
  cors: { origin: ORIGINS, methods: ["GET", "POST"] },
  // A member is dropped after pingInterval + pingTimeout of silence (85s). Generous, so
  // short network blips and phones switching Wi-Fi/mobile data don't kick anyone;
  // the app reconnects at once by itself when it notices (see use-room.ts).
  pingInterval: 25_000,
  pingTimeout: 60_000,
  maxHttpBufferSize: 16 * 1024,
});

// Each browser sends a random, secret client key so a reconnect keeps its seat and role.
io.use((socket, next) => {
  const ip = extractIp(socket.handshake.headers, socket.handshake.address);
  if (moderation.isBanned(ip)) return next(new Error("access restricted"));
  const key = socket.handshake.auth?.clientKey;
  if (typeof key !== "string" || !/^[\w-]{16,64}$/.test(key)) return next(new Error("invalid client key"));
  socket.data.clientKey = key;
  next();
});

io.engine.on("connection_error", (err) => {
  logWarn("socket.connection_error", { code: err.code, message: err.message, transport: err.context?.transport ?? undefined });
});

io.on("connection", (socket) => {
  const ip = extractIp(socket.handshake.headers, socket.handshake.address);
  traffic.trackSocket(socket.id, ip);
  socket.on("disconnect", () => {
    traffic.untrackSocket(socket.id);
  });
});

const { stop, admin } = registerHandlers(io, rooms);

await rooms.hydrate();
await loadRestarts(store);
await roomHistory.init(store);
await userReports.init(store);
await traffic.init(store);
await moderation.init(store);
void recordRestart({ at: Date.now(), kind: "start", detail: process.env.RENDER_GIT_COMMIT?.slice(0, 7) });
http.listen(PORT, () => {
  logInfo("server.start", {
    port: PORT,
    origins: ORIGINS,
    store: store.durable ? "upstash" : "memory only (scheduled parties are lost on restart)",
    adminPasswordSet: !!process.env.ADMIN_PASSWORD,
    node: process.version,
    commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7),
  });
});

// Server freezes: if the event loop is blocked (CPU starved on the free plan, a slow
// handler), every connection stalls at once. Catch it as it happens...
let lastTick = Date.now();
let minuteMaxLate = 0;
setInterval(() => {
  const late = Date.now() - lastTick - 1000;
  minuteMaxLate = Math.max(minuteMaxLate, late);
  if (late > 2000) logWarn("server.stall", { ms: late, rooms: rooms.size, sockets: io.engine.clientsCount });
  lastTick = Date.now();
}, 1000).unref();
// ...and summarize how responsive it was in each heartbeat.
const loopDelay = monitorEventLoopDelay({ resolution: 20 });
loopDelay.enable();

// Health history for the admin panel: one sample a minute, six hours kept.
setInterval(() => {
  const mem = process.memoryUsage();
  recordHealth({
    t: Date.now(),
    rssMb: Math.round(mem.rss / 1048576),
    heapMb: Math.round(mem.heapUsed / 1048576),
    sockets: io.engine.clientsCount,
    rooms: rooms.size,
    inRooms: rooms.peopleInRooms(),
    lagMaxMs: Math.max(0, Math.round(minuteMaxLate)),
  });
  minuteMaxLate = 0;
}, 60_000).unref();

// Heartbeat: load and memory every 5 minutes, so slowdowns and leaks show up in the logs.
setInterval(() => {
  const mem = process.memoryUsage();
  const rssMb = Math.round(mem.rss / 1048576);
  const lagP99 = Math.round(loopDelay.percentile(99) / 1e6);
  const lagMax = Math.round(loopDelay.max / 1e6);
  loopDelay.reset();
  (rssMb > 400 || lagMax > 1000 ? logWarn : logInfo)("server.heartbeat", {
    lagP99Ms: lagP99,
    lagMaxMs: lagMax,
    rssMb,
    heapMb: Math.round(mem.heapUsed / 1048576),
    rooms: rooms.size,
    sockets: io.engine.clientsCount,
    uptime: Math.round(process.uptime()),
  });
}, 5 * 60_000).unref();


for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    // Render sends SIGTERM on every deploy and restart. Rooms live in memory, so clients
    // will restore them from their side when they reconnect.
    logWarn("server.stop", { signal: sig, rooms: rooms.size, sockets: io.engine.clientsCount, uptime: Math.round(process.uptime()) });
    stop();
    io.close();
    const flushAll = Promise.allSettled([
      recordRestart({ at: Date.now(), kind: "stop", detail: `${sig} after ${Math.round(process.uptime() / 60)} min` }),
      roomHistory.flush(),
      traffic.flush(),
    ]);
    const closed = new Promise<void>((resolve) => http.close(() => resolve()));
    Promise.allSettled([flushAll, closed]).finally(() => process.exit(0));
    setTimeout(() => process.exit(0), 4000).unref();
  });
}
