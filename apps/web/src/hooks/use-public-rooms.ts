"use client";

import type { RoomSummary } from "@watchalong/shared";
import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/api";

export interface PublicRooms {
  /** null until the first response arrives. */
  live: RoomSummary[] | null;
  upcoming: RoomSummary[];
  error: string | null;
}

/**
 * One shared poll of the public room list, so the hero and the shelves on the
 * landing page don't each hit the server.
 */
let state: PublicRooms = { live: null, upcoming: [], error: null };
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;
let users = 0;
let timer: ReturnType<typeof setInterval> | null = null;

function set(next: PublicRooms) {
  state = next;
  listeners.forEach((l) => l());
}

export function refreshPublicRooms(): Promise<void> {
  inflight ??= api
    .listRooms()
    .then((r) => set({ live: r.rooms, upcoming: r.upcoming ?? [], error: null }))
    .catch((e: Error) => set({ ...state, live: state.live ?? [], error: e.message }))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const SERVER_SNAPSHOT: PublicRooms = { live: null, upcoming: [], error: null };

export function usePublicRooms(): PublicRooms {
  useEffect(() => {
    users++;
    if (users === 1) {
      void refreshPublicRooms();
      timer = setInterval(() => document.visibilityState === "visible" && void refreshPublicRooms(), 15_000);
    }
    return () => {
      users--;
      if (users === 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, []);
  return useSyncExternalStore(subscribe, () => state, () => SERVER_SNAPSHOT);
}
