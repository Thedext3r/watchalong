import type { RoomRestore } from "@watchalong/shared";

// Per-browser identity. The client key is a secret that lets a reconnecting tab
// reclaim its seat (and role) in a room; it is never shown to other members.

const KEY = "wa:clientKey";
const NAME = "wa:name";

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

let memoryKey: string | null = null;

export function getClientKey(): string {
  const existing = safe(() => localStorage.getItem(KEY), null);
  if (existing && /^[\w-]{16,64}$/.test(existing)) return existing;
  const key = memoryKey ?? crypto.randomUUID().replace(/-/g, "");
  memoryKey = key;
  safe(() => localStorage.setItem(KEY, key), undefined);
  return key;
}

export function getSavedName(): string {
  return safe(() => localStorage.getItem(NAME) ?? "", "");
}

export function saveName(name: string) {
  safe(() => localStorage.setItem(NAME, name), undefined);
}

export function getRoomPassword(roomId: string): string | undefined {
  return safe(() => sessionStorage.getItem(`wa:pw:${roomId}`) ?? undefined, undefined);
}

export function saveRoomPassword(roomId: string, pw: string | undefined) {
  safe(() => (pw ? sessionStorage.setItem(`wa:pw:${roomId}`, pw) : sessionStorage.removeItem(`wa:pw:${roomId}`)), undefined);
}

// What this browser last saw of a room, so a room lost in a server restart can be
// brought back even after a page refresh. Kept for a few hours, never shared.
const MEMORY_TTL_MS = 3 * 3600_000;

export function saveRoomMemory(roomId: string, restore: RoomRestore) {
  safe(() => localStorage.setItem(`wa:room:${roomId}`, JSON.stringify({ at: Date.now(), restore })), undefined);
}

export function loadRoomMemory(roomId: string): RoomRestore | null {
  return safe(() => {
    const raw = localStorage.getItem(`wa:room:${roomId}`);
    if (!raw) return null;
    const { at, restore } = JSON.parse(raw) as { at: number; restore: RoomRestore };
    if (Date.now() - at > MEMORY_TTL_MS) {
      localStorage.removeItem(`wa:room:${roomId}`);
      return null;
    }
    // Position was saved at `at`; move it forward to now if the video was playing.
    return restore.playing && !restore.live ? { ...restore, position: restore.position + (Date.now() - at) / 1000 } : restore;
  }, null);
}

export function forgetRoomMemory(roomId: string) {
  safe(() => localStorage.removeItem(`wa:room:${roomId}`), undefined);
}
