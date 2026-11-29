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
