import type { RoomSummary, Visibility } from "@watchalong/shared";
import { SERVER_URL } from "./config";
import { getClientKey } from "./identity";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Can't reach the Syncd server. It may be waking up, so try again in a few seconds.", 0);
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

export interface CreateRoomInput {
  name: string;
  visibility: Visibility;
  password?: string;
  /** Epoch ms for a scheduled party. */
  scheduledAt?: number;
  /** Optional YouTube link that starts automatically at the scheduled time. */
  videoUrl?: string;
}

export const api = {
  listRooms: () => request<{ rooms: RoomSummary[]; upcoming: RoomSummary[] }>("/api/rooms"),
  getRoom: (id: string) => request<{ room: RoomSummary }>(`/api/rooms/${encodeURIComponent(id)}`).then((r) => r.room),
  createRoom: (input: CreateRoomInput) =>
    request<{ id: string }>("/api/rooms", {
      method: "POST",
      // The creator's key lets the server give them host whenever they're in the room.
      body: JSON.stringify({ ...input, ownerKey: getClientKey() }),
    }).then((r) => r.id),
};
