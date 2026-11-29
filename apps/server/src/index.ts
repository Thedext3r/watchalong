import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { LIMITS, ROOM_CODE_RE, SCHEDULE_MAX_DAYS, parseYouTubeId } from "@watchalong/shared";
import { Server } from "socket.io";
import { z } from "zod";
import { registerHandlers, type IO } from "./handlers.js";
import { RoomManager } from "./manager.js";
import { RoomError } from "./room.js";
import { createStore } from "./store.js";
import { errorLogs } from "./error-log.js";
import { TrafficTracker } from "./traffic.js";
import { RateLimiter, cleanText } from "./util.js";
import { VideoError, fetchVideoInfo } from "./youtube.js";

const PORT = Number(process.env.PORT) || 4000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "ayoghee";
/** Comma-separated list of allowed web origins, e.g. https://watchalong.vercel.app */
const ORIGINS = (process.env.CLIENT_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const store = createStore();
const traffic = new TrafficTracker();
const rooms = new RoomManager({
  maxRooms: Number(process.env.MAX_ROOMS) || 500,
  emptyTtlMs: 10 * 60_000,
  store,
});
const createLimiter = new RateLimiter(5, 5 / 60);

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
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders(req) });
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

function clientIp(req: IncomingMessage) {
  const fwd = req.headers["x-forwarded-for"];
  return (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0].trim() || req.socket.remoteAddress || "unknown";
}

function checkAdminPassword(req: IncomingMessage): boolean {
  const raw = req.headers["x-admin-password"];
  const provided = Array.isArray(raw) ? raw[0] : raw;
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(ADMIN_PASSWORD, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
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
    if (req.method === "GET" && url.pathname === "/api/rooms") {
      traffic.recordHttpHit(clientIp(req));
      return send(req, res, 200, { rooms: rooms.listPublic(), upcoming: rooms.listUpcoming() });
    }
    if (req.method === "GET" && url.pathname === "/api/admin/stats") {
      if (!checkAdminPassword(req)) return send(req, res, 401, { error: "Invalid admin password." });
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
        rooms: allRooms,
        traffic: trafficSummary,
        errors: errorLogs.list(),
      });
    }
    if (req.method === "POST" && url.pathname === "/api/admin/errors/clear") {
      if (!checkAdminPassword(req)) return send(req, res, 401, { error: "Invalid admin password." });
      errorLogs.clear();
      return send(req, res, 200, { ok: true });
    }
    const m = url.pathname.match(/^\/api\/rooms\/([^/]+)$/);
    if (req.method === "GET" && m) {
      traffic.recordHttpHit(clientIp(req));
      const room = ROOM_CODE_RE.test(m[1]) ? rooms.get(m[1]) : undefined;
      return room ? send(req, res, 200, { room: room.summary() }) : send(req, res, 404, { error: "Room not found." });
    }
    if (req.method === "POST" && url.pathname === "/api/rooms") {
      if (!createLimiter.take(clientIp(req))) return send(req, res, 429, { error: "Too many rooms created. Wait a minute." });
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
        const vid = parseYouTubeId(videoUrl);
        if (!vid) return send(req, res, 400, { error: "That doesn't look like a YouTube link." });
        try {
          scheduledVideo = await fetchVideoInfo(vid);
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
      return send(req, res, 201, { id: room.id });
    }
    send(req, res, 404, { error: "Not found." });
  } catch (e) {
    if (e instanceof RoomError) return send(req, res, 400, { error: e.message });
    errorLogs.record("http", e, `${req.method || "GET"} ${url.pathname}`);
    console.error(e);
    send(req, res, 500, { error: "Server error." });
  }
});

const io: IO = new Server(http, {
  cors: { origin: ORIGINS, methods: ["GET", "POST"] },
  pingInterval: 20_000,
  pingTimeout: 20_000,
  maxHttpBufferSize: 16 * 1024,
});

// Each browser sends a random, secret client key so a reconnect keeps its seat and role.
io.use((socket, next) => {
  const key = socket.handshake.auth?.clientKey;
  if (typeof key !== "string" || !/^[\w-]{16,64}$/.test(key)) return next(new Error("invalid client key"));
  socket.data.clientKey = key;
  next();
});

io.engine.on("connection_error", (err) => {
  errorLogs.record("socket-engine", err.message || "Connection error", `code=${err.code}`);
});

io.on("connection", (socket) => {
  const fwd = socket.handshake.headers["x-forwarded-for"];
  const ip = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0].trim() || socket.handshake.address || "unknown";
  traffic.trackSocket(socket.id, ip);
  socket.on("disconnect", () => {
    traffic.untrackSocket(socket.id);
  });
});

const stop = registerHandlers(io, rooms);

await rooms.hydrate();
http.listen(PORT, () => {
  console.log(
    `Couch server listening on :${PORT} (origins: ${ORIGINS.join(", ")}; scheduled parties ${
      store.durable ? "saved to Upstash" : "kept in memory only"
    })`,
  );
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    stop();
    io.close();
    http.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
