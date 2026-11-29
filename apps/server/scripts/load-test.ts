/**
 * Load test: how many people can one Syncd server handle?
 *
 *   npm run build --workspace=@watchalong/server
 *   npm run loadtest --workspace=@watchalong/server -- --stages 50,100,250,500,1000
 *
 * For each stage it starts a fresh local server, connects that many simulated
 * viewers spread over rooms (50 per room, the room limit), and has them chat and
 * react like a busy watch party. It measures join success, message latency,
 * delivery, and the server's CPU and memory, then estimates capacity on Render.
 *
 * Runs against a server it starts itself on this machine. Never point load at a
 * server real people are using.
 */
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { io, type Socket } from "socket.io-client";

// ---------- options ----------

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith("--")) args.set(a.slice(2), process.argv[i + 1]?.startsWith("--") ? "true" : (process.argv[++i] ?? "true"));
}
const STAGES = (args.get("stages") ?? "50,100,250,500,1000").split(",").map(Number).filter((n) => n > 0);
const PER_ROOM = Number(args.get("per-room") ?? 50);
/** Average seconds between chat messages, per viewer. */
const CHAT_EVERY = Number(args.get("chat-every") ?? 20);
/** Average seconds between emoji reactions, per viewer. */
const REACT_EVERY = Number(args.get("react-every") ?? 15);
const DURATION = Number(args.get("duration") ?? 30);
const JOINS_PER_SEC = Number(args.get("join-rate") ?? 100);
const PORT = Number(args.get("port") ?? 4100);
const URL_ = `http://127.0.0.1:${PORT}`;

const here = dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = join(here, "..", "dist", "index.js");

// ---------- helpers ----------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const key = () => randomBytes(16).toString("hex");
const fakeIp = () => `10.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}`;
const pct = (xs: number[], p: number) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
/** Seconds to wait for an exponential (Poisson) event with the given mean. */
const nextIn = (mean: number) => -Math.log(1 - Math.random()) * mean * 1000;

/** Total CPU seconds a process has used, from `ps` (works on macOS and Linux). */
function cpuSeconds(pid: number): number {
  const out = execFileSync("ps", ["-o", "time=", "-p", String(pid)]).toString().trim();
  const parts = out.split(/[:-]/).map(Number);
  // [[dd-]hh:]mm:ss(.ss)
  let s = 0;
  for (const p of parts) s = s * 60 + p;
  return s;
}
function rssMb(pid: number): number {
  return Number(execFileSync("ps", ["-o", "rss=", "-p", String(pid)]).toString().trim()) / 1024;
}

async function startServer(): Promise<ChildProcess> {
  const child = spawn(process.execPath, ["--max-old-space-size=450", SERVER_ENTRY], {
    env: { ...process.env, PORT: String(PORT), CLIENT_ORIGIN: "http://localhost:3000", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" },
    stdio: ["ignore", "ignore", "pipe"],
  });
  child.stderr?.on("data", (d) => process.stderr.write(`[server] ${d}`));
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${URL_}/health`)).ok) return child;
    } catch {
      /* not up yet */
    }
    await sleep(100);
  }
  child.kill();
  throw new Error("server didn't start; run `npm run build --workspace=@watchalong/server` first");
}

async function createRoom(i: number): Promise<string> {
  const res = await fetch(`${URL_}/api/rooms`, {
    method: "POST",
    // Each room "comes from" a different address so the per-IP room limit doesn't
    // stop the test. This only matters for this local server.
    headers: { "content-type": "application/json", "x-forwarded-for": fakeIp() },
    body: JSON.stringify({ name: `Load room ${i}`, visibility: "private" }),
  });
  const j = (await res.json()) as { id?: string; error?: string };
  if (!j.id) throw new Error(`create room failed: ${j.error}`);
  return j.id;
}

// ---------- one stage ----------

interface Bot {
  socket: Socket;
  room: string;
  joined: boolean;
  timers: ReturnType<typeof setTimeout>[];
}

async function stage(users: number) {
  const server = await startServer();
  const pid = server.pid!;
  const roomCount = Math.ceil(users / PER_ROOM);
  const rooms = await Promise.all(Array.from({ length: roomCount }, (_, i) => createRoom(i)));
  const roomSize = new Map<string, number>();

  const bots: Bot[] = [];
  const joinMs: number[] = [];
  let joinFail = 0;
  let sent = 0;
  let sendErrors = 0;
  let delivered = 0;
  let expected = 0;
  const latency: number[] = [];
  const disconnects = { count: 0 };

  // Connect and join, at a steady arrival rate.
  const t0 = Date.now();
  for (let i = 0; i < users; i++) {
    const room = rooms[Math.floor(i / PER_ROOM)];
    const socket = io(URL_, { transports: ["websocket"], auth: { clientKey: key() }, reconnection: false, forceNew: true });
    const bot: Bot = { socket, room, joined: false, timers: [] };
    bots.push(bot);
    const observer = i % PER_ROOM === 0; // one per room records latency
    socket.on("chat:message", (m: { text?: string }) => {
      if (!m.text?.startsWith("lt:")) return;
      delivered++;
      if (observer) latency.push(Date.now() - Number(m.text.split(":")[2]));
    });
    socket.on("disconnect", () => disconnects.count++);
    const started = Date.now();
    socket.on("connect", async () => {
      try {
        const res = (await socket.timeout(15_000).emitWithAck("room:join", { roomId: room, name: `Bot ${i}` })) as { ok: boolean };
        if (!res.ok) throw new Error("join refused");
        bot.joined = true;
        joinMs.push(Date.now() - started);
        roomSize.set(room, (roomSize.get(room) ?? 0) + 1);
      } catch {
        joinFail++;
      }
    });
    socket.on("connect_error", () => joinFail++);
    if ((i + 1) % JOINS_PER_SEC === 0) await sleep(1000);
  }
  // Wait for joins to settle.
  for (let i = 0; i < 100 && joinMs.length + joinFail < users; i++) await sleep(200);
  const joinSecs = (Date.now() - t0) / 1000;

  // Busy watch party: chat and reactions for DURATION seconds.
  const cpuStart = cpuSeconds(pid);
  const wallStart = Date.now();
  let peakRss = rssMb(pid);
  const rssTimer = setInterval(() => (peakRss = Math.max(peakRss, rssMb(pid))), 1000);
  let msgId = 0;
  const stopAt = Date.now() + DURATION * 1000;
  for (const bot of bots) {
    if (!bot.joined) continue;
    const chat = () => {
      if (Date.now() > stopAt) return;
      const id = ++msgId;
      sent++;
      expected += roomSize.get(bot.room) ?? 0;
      bot.socket
        .timeout(10_000)
        .emitWithAck("chat:send", { text: `lt:${id}:${Date.now()}` })
        .then((r: { ok: boolean }) => !r.ok && sendErrors++)
        .catch(() => sendErrors++);
      bot.timers.push(setTimeout(chat, nextIn(CHAT_EVERY)));
    };
    const react = () => {
      if (Date.now() > stopAt) return;
      bot.socket.emit("reaction:send", "🔥");
      bot.timers.push(setTimeout(react, nextIn(REACT_EVERY)));
    };
    bot.timers.push(setTimeout(chat, nextIn(CHAT_EVERY)));
    bot.timers.push(setTimeout(react, nextIn(REACT_EVERY)));
  }
  await sleep(DURATION * 1000 + 3000); // let the last messages arrive
  clearInterval(rssTimer);
  const cpu = (cpuSeconds(pid) - cpuStart) / ((Date.now() - wallStart) / 1000);

  for (const b of bots) {
    b.timers.forEach(clearTimeout);
    b.socket.disconnect();
  }
  server.kill();
  await sleep(500);

  const joined = joinMs.length;
  return {
    users,
    rooms: roomCount,
    joined,
    joinFail,
    joinSecs,
    joinP95: pct(joinMs, 95),
    sent,
    sendErrors,
    deliveredPct: expected ? (delivered / expected) * 100 : 100,
    deliveriesPerSec: delivered / DURATION,
    p50: pct(latency, 50),
    p95: pct(latency, 95),
    p99: pct(latency, 99),
    cpu,
    peakRss,
  };
}

// ---------- run ----------

const fmt = (n: number, d = 0) => (Number.isFinite(n) ? n.toFixed(d) : "-");
console.log(
  `Syncd load test: ${PER_ROOM} per room, each viewer chats every ~${CHAT_EVERY}s and reacts every ~${REACT_EVERY}s, ${DURATION}s per stage\n`,
);
console.log("users  rooms  joined  join p95  msgs/s  deliveries/s  delivered  latency p50/p95/p99   server CPU  memory");
const results = [];
for (const n of STAGES) {
  const r = await stage(n);
  results.push(r);
  console.log(
    [
      String(r.users).padStart(5),
      String(r.rooms).padStart(6),
      `${r.joined}/${r.users}`.padStart(9),
      `${fmt(r.joinP95)}ms`.padStart(9),
      fmt(r.sent / DURATION, 1).padStart(7),
      fmt(r.deliveriesPerSec).padStart(13),
      `${fmt(r.deliveredPct, 1)}%`.padStart(10),
      `${fmt(r.p50)}/${fmt(r.p95)}/${fmt(r.p99)}ms`.padStart(21),
      `${fmt(r.cpu * 100, 1)}%`.padStart(11),
      `${fmt(r.peakRss)}MB`.padStart(7),
    ].join(" "),
  );
  if (r.sendErrors) console.log(`       ${r.sendErrors} chat sends were refused or timed out`);
}

// Capacity estimate: find where the measured CPU and memory cross 70% of each
// Render plan, interpolating between stages. Server CPU isn't linear in users
// (there's a fixed baseline), so this beats dividing by one stage.
const at = (users: number, pick: (r: (typeof results)[number]) => number) => {
  const pts = results.map((r) => [r.users, pick(r)] as const);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (users <= x1) return y0 + ((y1 - y0) * (users - x0)) / (x1 - x0);
  }
  const [x0, y0] = pts.at(-2) ?? pts[0];
  const [x1, y1] = pts.at(-1)!;
  return y1 + ((y1 - y0) / Math.max(1, x1 - x0)) * (users - x1);
};
const capacity = (limit: number, pick: (r: (typeof results)[number]) => number) => {
  let lo = 0;
  let hi = 200_000;
  if (at(1, pick) > limit) return 0;
  while (hi - lo > 5) {
    const mid = (lo + hi) / 2;
    if (at(mid, pick) > limit) hi = mid;
    else lo = mid;
  }
  return lo;
};
const plans: [string, number, number][] = [
  ["Render Free (0.1 CPU, 512 MB)", 0.1, 512],
  ["Render Starter $7 (0.5 CPU, 512 MB)", 0.5, 512],
  ["Render Standard $25 (1 CPU, 2 GB)", 1, 2048],
];
console.log("\nRough capacity at this activity level (staying under 70% of the plan's CPU and memory):");
for (const [name, cores, mem] of plans) {
  const byCpu = capacity(cores * 0.7, (r) => r.cpu);
  const byMem = capacity(mem * 0.7, (r) => r.peakRss);
  const beyond = Math.min(byCpu, byMem) > (results.at(-1)?.users ?? 0);
  console.log(
    `  ${name.padEnd(38)} ~${fmt(Math.min(byCpu, byMem))} viewers (${byCpu < byMem ? "CPU" : "memory"} bound)${beyond ? ", extrapolated past the largest stage" : ""}`,
  );
}
console.log("\nThis machine's CPU is likely 2-3x faster than a Render shared core, so expect roughly a half to a third of these numbers on Render.");
process.exit(0);
