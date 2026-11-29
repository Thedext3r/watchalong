import type { RoomSummary, Visibility } from "@watchalong/shared";
import { SERVER_URL } from "./config";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Can't reach the Couch server. It may be waking up, so try again in a few seconds.", 0);
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(body.error || `Request failed (${res.status})`, res.status);
  return body;
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export const api = {
  listRooms: () => request<{ rooms: RoomSummary[] }>("/api/rooms").then((r) => r.rooms),
  getRoom: (id: string) => request<{ room: RoomSummary }>(`/api/rooms/${encodeURIComponent(id)}`).then((r) => r.room),
  createRoom: (input: { name: string; visibility: Visibility; password?: string }) =>
    request<{ id: string }>("/api/rooms", { method: "POST", body: JSON.stringify(input) }).then((r) => r.id),
};
