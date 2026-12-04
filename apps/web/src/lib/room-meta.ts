import { ROOM_CODE_RE, type RoomSummary } from "@watchalong/shared";
import { SERVER_URL } from "./config";

export function getSiteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "https://watchalong-room.vercel.app";
}

export async function fetchRoomSummary(roomId: string): Promise<RoomSummary | null> {
  const id = roomId.toLowerCase();
  if (!ROOM_CODE_RE.test(id)) return null;
  try {
    const res = await fetch(`${SERVER_URL}/api/rooms/${encodeURIComponent(id)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { room?: RoomSummary };
    return data.room ?? null;
  } catch {
    return null;
  }
}
