import type { Metadata } from "next";
import { ROOM_CODE_RE } from "@watchalong/shared";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RoomView } from "@/components/room/room-view";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchRoomSummary } from "@/lib/room-meta";

export async function generateMetadata({ params }: PageProps<"/r/[roomId]">): Promise<Metadata> {
  const { roomId } = await params;
  const id = roomId.toLowerCase();
  if (!ROOM_CODE_RE.test(id)) return {};
  const room = await fetchRoomSummary(id);

  const title = room ? `Join "${room.name}" on Syncd` : `You're invited to a Syncd Watch Party`;
  const video = room?.nowPlaying ?? room?.schedule?.video ?? null;
  const parts: string[] = [];
  if (room?.nowPlaying?.title) parts.push(`Now playing: ${room.nowPlaying.title}`);
  else if (video?.title) parts.push(`Up next: ${video.title}`);
  if (room && room.memberCount > 0) parts.push(`${room.memberCount} watching now`);
  if (room?.hasPassword) parts.push("Password protected");
  const description =
    parts.length > 0
      ? `${parts.join(" · ")} — Watch together in real time on Syncd.`
      : `Tap to join room ${id.toUpperCase()} and watch YouTube, Twitch & Kick together in real time.`;

  return {
    title,
    description,
    openGraph: {
      type: "website",
      siteName: "Syncd",
      url: `/r/${id}`,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default function RoomPage({ params }: PageProps<"/r/[roomId]">) {
  // Route params are request-time data under Cache Components, so resolve them inside Suspense.
  return (
    <Suspense fallback={<RoomSkeleton />}>
      {params.then(({ roomId }) => {
        const id = roomId.toLowerCase();
        if (!ROOM_CODE_RE.test(id)) notFound();
        return <RoomView roomId={id} />;
      })}
    </Suspense>
  );
}

function RoomSkeleton() {
  return (
    <div className="flex h-dvh flex-col">
      <div className="h-14 border-b" />
      <div className="grid flex-1 place-items-center p-4">
        <Skeleton className="h-72 w-full max-w-md rounded-xl" />
      </div>
    </div>
  );
}
