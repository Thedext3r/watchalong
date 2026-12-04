import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const DRIVE_ID_RE = /^[a-zA-Z0-9_-]{15,64}$/;
const MAX_ACTIVE_STREAMS = 12;

let activeStreams = 0;

export function getActiveDriveStreams(): number {
  return activeStreams;
}

async function fetchDriveStream(url: string, range: string | undefined, signal: AbortSignal): Promise<Response> {
  const headers: Record<string, string> = { "User-Agent": "Mozilla/5.0" };
  if (range) headers.Range = range;
  return fetch(url, { headers, redirect: "follow", signal });
}

/**
 * Proxy a public Google Drive video with HTTP Range support so HTML5 <video> can
 * stream, seek, and change playback speed smoothly across all browsers.
 */
export async function handleDriveStream(
  fileId: string,
  req: IncomingMessage,
  res: ServerResponse,
  cors: Record<string, string>,
) {
  if (!DRIVE_ID_RE.test(fileId)) {
    res.writeHead(400, { "Content-Type": "application/json", ...cors });
    res.end(JSON.stringify({ error: "Invalid Google Drive file id." }));
    return;
  }
  if (activeStreams >= MAX_ACTIVE_STREAMS) {
    res.writeHead(503, { "Content-Type": "application/json", ...cors });
    res.end(JSON.stringify({ error: "Too many active Drive streams. Try again shortly." }));
    return;
  }

  const ac = new AbortController();
  req.on("close", () => ac.abort());

  const range = typeof req.headers.range === "string" ? req.headers.range : undefined;
  const primaryUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;

  activeStreams += 1;
  try {
    let upstream = await fetchDriveStream(primaryUrl, range, ac.signal);
    const ct = upstream.headers.get("content-type") || "";
    if (!upstream.ok || ct.includes("text/html")) {
      await upstream.body?.cancel();
      const fallbackUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}&confirm=t`;
      upstream = await fetchDriveStream(fallbackUrl, range, ac.signal);
    }

    const finalCt = upstream.headers.get("content-type") || "video/mp4";
    if (!upstream.ok || finalCt.includes("text/html") || !upstream.body) {
      await upstream.body?.cancel();
      res.writeHead(404, { "Content-Type": "application/json", ...cors });
      res.end(JSON.stringify({ error: "Could not stream this Google Drive file. Make sure it is shared publicly." }));
      return;
    }

    const outHeaders: Record<string, string> = {
      ...cors,
      "Content-Type": finalCt.startsWith("video/") || finalCt.startsWith("application/octet-stream") ? finalCt : "video/mp4",
      "Accept-Ranges": upstream.headers.get("accept-ranges") || "bytes",
      "Cache-Control": "private, max-age=3600",
    };
    const len = upstream.headers.get("content-length");
    if (len) outHeaders["Content-Length"] = len;
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) outHeaders["Content-Range"] = contentRange;

    res.writeHead(upstream.status === 206 ? 206 : 200, outHeaders);
    await pipeline(Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]), res);
  } catch (e) {
    if (ac.signal.aborted) return;
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json", ...cors });
      res.end(JSON.stringify({ error: "Failed to stream Google Drive file." }));
    } else {
      res.destroy(e instanceof Error ? e : undefined);
    }
  } finally {
    activeStreams = Math.max(0, activeStreams - 1);
  }
}
