import { ROOM_CODE_RE } from "@watchalong/shared";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RoomView } from "@/components/room/room-view";
import { Skeleton } from "@/components/ui/skeleton";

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
