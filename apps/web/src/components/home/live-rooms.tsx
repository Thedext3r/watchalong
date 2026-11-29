"use client";

import type { RoomSummary } from "@watchalong/shared";
import { CalendarClock, ChevronRight, Tv } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { api } from "@/lib/api";
import { relativeStart, startLabel } from "@/lib/calendar";
import { CalendarMenu } from "../room/calendar-menu";
import { CreateRoomDialog } from "./create-room-dialog";

const reveal = {
  initial: { opacity: 0, y: 30 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.7, ease: [0.32, 0.72, 0, 1] as const },
};

/** Live Now and Upcoming shelves, Apple TV style. */
export function LiveRooms() {
  const [live, setLive] = useState<RoomSummary[] | null>(null);
  const [upcoming, setUpcoming] = useState<RoomSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const now = useNow(1000);

  const apply = (r: { rooms: RoomSummary[]; upcoming: RoomSummary[] }) => {
    setLive(r.rooms);
    setUpcoming(r.upcoming ?? []);
    setError(null);
  };

  const load = useCallback(() => {
    api
      .listRooms()
      .then(apply)
      .catch((e: Error) => {
        setError(e.message);
        setLive((l) => l ?? []);
      });
  }, []);

  useEffect(() => {
    api
      .listRooms()
      .then(apply)
      .catch((e: Error) => {
        setError(e.message);
        setLive([]);
      });
    const t = setInterval(() => document.visibilityState === "visible" && load(), 15_000);
    return () => clearInterval(t);
  }, [load]);

  const shelfPad = "px-[max(1.25rem,calc((100vw-64rem)/2+1.25rem))]";

  return (
    <>
      {/* Upcoming */}
      <section id="upcoming" className="scroll-mt-16 py-16">
        <motion.div {...reveal} className="mx-auto flex max-w-5xl flex-wrap items-end justify-between gap-4 px-5">
          <div>
            <h2 className="text-display text-4xl sm:text-5xl">Coming up.</h2>
            <p className="mt-2 text-[17px] text-muted-foreground">Public watch parties on the calendar. Grab a reminder.</p>
          </div>
          <CreateRoomDialog scheduled>
            <Button variant="tinted">
              <CalendarClock /> Schedule a Party
            </Button>
          </CreateRoomDialog>
        </motion.div>

        {upcoming.length === 0 ? (
          <motion.div {...reveal} className="mx-auto mt-8 max-w-5xl px-5">
            <div className="flex flex-col items-center gap-3 rounded-[28px] border border-dashed border-separator px-6 py-12 text-center">
              <CalendarClock className="size-7 text-muted-foreground" />
              <p className="text-[17px] font-semibold">Nothing scheduled yet</p>
              <p className="max-w-sm text-[15px] text-muted-foreground">
                Schedule a public party and it shows up here with a live countdown.
              </p>
            </div>
          </motion.div>
        ) : (
          <div className={`scrollbar-none mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4 ${shelfPad}`}>
            {upcoming.map((r, i) => (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, x: 40 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.06, duration: 0.6, ease: [0.32, 0.72, 0, 1] }}
                className="w-72 shrink-0 snap-start overflow-hidden rounded-[24px] bg-card shadow-apple ring-1 ring-black/5 sm:w-80 dark:ring-white/10"
              >
                <Link href={`/r/${r.id}`} className="block">
                  <div className="relative aspect-video bg-gradient-to-br from-[#5e5ce6] via-[#ff2d55] to-[#ff9f0a]">
                    {r.schedule?.video && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.schedule.video.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
                    )}
                    <span className="glass-dark absolute top-2.5 left-2.5 rounded-full px-2.5 py-1 font-mono text-xs font-semibold text-white tabular-nums">
                      {now ? relativeStart(r.schedule!.at, now) : startLabel(r.schedule!.at)}
                    </span>
                  </div>
                  <div className="px-4 pt-3">
                    <p className="truncate text-[15px] font-semibold">{r.name}</p>
                    <p className="truncate text-[13px] text-muted-foreground">{startLabel(r.schedule!.at)}</p>
                  </div>
                </Link>
                <div className="flex items-center gap-2 p-4 pt-3">
                  <CalendarMenu
                    variant="tinted"
                    event={{ title: r.name, start: r.schedule!.at, url: `${typeof window === "undefined" ? "" : window.location.origin}/r/${r.id}` }}
                  />
                  <Button asChild size="sm" variant="secondary">
                    <Link href={`/r/${r.id}`}>Lobby</Link>
                  </Button>
                </div>
              </motion.div>
            ))}
            <div className="w-1 shrink-0" />
          </div>
        )}
      </section>

      {/* Live now */}
      <section id="live" className="scroll-mt-16 py-16">
        <motion.div {...reveal} className="mx-auto max-w-5xl px-5">
          <h2 className="text-display flex items-center gap-3 text-4xl sm:text-5xl">
            <span className="relative flex size-3">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-system-red opacity-75" />
              <span className="relative inline-flex size-3 rounded-full bg-system-red" />
            </span>
            Live now.
          </h2>
          <p className="mt-2 text-[17px] text-muted-foreground">Public parties happening right now. Jump in.</p>
        </motion.div>

        {live === null ? (
          <div className="mx-auto mt-8 flex max-w-5xl gap-5 overflow-hidden px-5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="w-72 shrink-0">
                <div className="aspect-video animate-pulse rounded-2xl bg-fill" />
                <div className="mt-3 h-4 w-40 animate-pulse rounded bg-fill" />
              </div>
            ))}
          </div>
        ) : live.length === 0 ? (
          <motion.div {...reveal} className="mx-auto mt-8 max-w-5xl px-5">
            <div className="flex flex-col items-center gap-4 rounded-[28px] bg-card px-6 py-14 text-center shadow-apple">
              <div className="grid size-14 place-items-center rounded-2xl bg-fill">
                <Tv className="size-6 text-muted-foreground" />
              </div>
              <div>
                <p className="text-[17px] font-semibold">{error ? "Can't reach the server" : "It's quiet right now"}</p>
                <p className="mx-auto mt-1 max-w-sm text-[15px] text-muted-foreground">
                  {error ?? "Start a party and turn on List Publicly. It will appear here for everyone."}
                </p>
              </div>
              <CreateRoomDialog>
                <Button variant="tinted">Start a Watch Party</Button>
              </CreateRoomDialog>
            </div>
          </motion.div>
        ) : (
          <div className={`scrollbar-none mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4 ${shelfPad}`}>
            {live.map((r, i) => (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, x: 40 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.06, duration: 0.6, ease: [0.32, 0.72, 0, 1] }}
                className="w-72 shrink-0 snap-start sm:w-80"
              >
                <Link href={`/r/${r.id}`} className="group block outline-none">
                  <div className="relative aspect-video overflow-hidden rounded-2xl bg-fill shadow-apple transition-transform duration-500 ease-apple group-hover:scale-[1.03] group-focus-visible:ring-4 group-focus-visible:ring-ring/40">
                    {r.nowPlaying ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.nowPlaying.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <div className="grid size-full place-items-center">
                        <Tv className="size-8 text-muted-foreground" />
                      </div>
                    )}
                    <span className="glass-dark absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-white">
                      <span className="size-1.5 rounded-full bg-system-red" /> LIVE · {r.memberCount}
                    </span>
                  </div>
                  <p className="mt-3 truncate text-[15px] font-semibold">{r.name}</p>
                  <p className="truncate text-[13px] text-muted-foreground">{r.nowPlaying ? r.nowPlaying.title : "Choosing what to watch"}</p>
                </Link>
              </motion.div>
            ))}
            <div className="w-1 shrink-0" />
          </div>
        )}
        {live && live.length > 0 && (
          <div className="mx-auto mt-2 max-w-5xl px-5">
            <Button variant="link" className="px-0 text-[15px]" onClick={load}>
              Refresh <ChevronRight className="size-4" />
            </Button>
          </div>
        )}
      </section>
    </>
  );
}
