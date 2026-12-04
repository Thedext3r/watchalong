import { PROVIDER_NAME } from "@watchalong/shared";
import { ImageResponse } from "next/og";
import { fetchRoomSummary } from "@/lib/room-meta";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function RoomOpenGraphImage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const id = roomId.toLowerCase();
  const room = await fetchRoomSummary(id);

  const roomName = room?.name || "Watch Party";
  const nowPlaying = room?.nowPlaying?.title || null;
  const platform = room?.nowPlaying?.provider ? PROVIDER_NAME[room.nowPlaying.provider].toUpperCase() : null;
  const members = room?.memberCount ?? 0;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "58px 64px",
          backgroundColor: "#09090b",
          backgroundImage:
            "radial-gradient(circle at 86% 18%, rgba(198,255,61,0.22), transparent 44%), radial-gradient(circle at 14% 86%, rgba(255,61,165,0.18), transparent 44%), radial-gradient(circle at 80% 88%, rgba(61,225,255,0.14), transparent 40%)",
          color: "#fafafa",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top Row: Brand + Invite Badge + Room Code */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "52px",
                height: "52px",
                borderRadius: "14px",
                backgroundColor: "#c6ff3d",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#09090b",
                fontSize: "24px",
                fontWeight: 900,
              }}
            >
              ▶
            </div>
            <div style={{ fontSize: "30px", fontWeight: 800, letterSpacing: "-0.03em" }}>SYNCD</div>
            <div
              style={{
                marginLeft: "10px",
                padding: "8px 18px",
                borderRadius: "999px",
                backgroundColor: "rgba(198,255,61,0.14)",
                border: "1px solid rgba(198,255,61,0.38)",
                color: "#c6ff3d",
                fontSize: "18px",
                fontWeight: 700,
                letterSpacing: "0.06em",
              }}
            >
              WATCH PARTY INVITE
            </div>
          </div>

          <div
            style={{
              display: "flex",
              padding: "10px 20px",
              borderRadius: "12px",
              backgroundColor: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "#d4d4d8",
              fontSize: "20px",
              fontWeight: 700,
              letterSpacing: "0.08em",
            }}
          >
            {`ROOM · ${id.toUpperCase()}`}
          </div>
        </div>

        {/* Middle: Room Title & Now Playing */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "1020px" }}>
          <div
            style={{
              fontSize: roomName.length > 28 ? "54px" : "68px",
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            }}
          >
            {roomName}
          </div>

          {nowPlaying ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "14px",
                padding: "16px 22px",
                borderRadius: "18px",
                backgroundColor: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.12)",
              }}
            >
              {platform && (
                <div
                  style={{
                    padding: "5px 12px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(255,61,165,0.2)",
                    color: "#ff5cb3",
                    fontSize: "16px",
                    fontWeight: 700,
                  }}
                >
                  {platform}
                </div>
              )}
              <div style={{ display: "flex", fontSize: "24px", color: "#e4e4e7", fontWeight: 600 }}>
                {`Now playing: ${nowPlaying.length > 58 ? `${nowPlaying.slice(0, 58)}…` : nowPlaying}`}
              </div>
            </div>
          ) : (
            <div style={{ fontSize: "28px", color: "#a1a1aa", lineHeight: 1.35 }}>
              You&apos;re invited to watch YouTube, Twitch &amp; Kick together in real time.
            </div>
          )}
        </div>

        {/* Bottom Row: Status + CTA */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "18px", fontSize: "22px", color: "#a1a1aa" }}>
            {members > 0 ? (
              <div style={{ display: "flex", alignItems: "center", gap: "10px", color: "#e4e4e7", fontWeight: 600 }}>
                <div style={{ width: "12px", height: "12px", borderRadius: "999px", backgroundColor: "#4ade80" }} />
                {`${members} ${members === 1 ? "person" : "people"} watching`}
              </div>
            ) : (
              <div style={{ display: "flex" }}>Synced playback · Live chat · Voice</div>
            )}
            {room?.hasPassword && <div style={{ color: "#fbbf24" }}>· Password required</div>}
          </div>

          <div
            style={{
              backgroundColor: "#c6ff3d",
              color: "#09090b",
              padding: "16px 32px",
              borderRadius: "999px",
              fontSize: "24px",
              fontWeight: 800,
            }}
          >
            Join Watch Party →
          </div>
        </div>
      </div>
    ),
    size,
  );
}
