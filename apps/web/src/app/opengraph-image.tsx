import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          backgroundColor: "#09090b",
          backgroundImage:
            "radial-gradient(circle at 85% 20%, rgba(198,255,61,0.18), transparent 45%), radial-gradient(circle at 15% 85%, rgba(255,61,165,0.16), transparent 45%)",
          color: "#fafafa",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "16px",
              backgroundColor: "#c6ff3d",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#09090b",
              fontSize: "28px",
              fontWeight: 900,
            }}
          >
            ▶
          </div>
          <div style={{ fontSize: "34px", fontWeight: 800, letterSpacing: "-0.03em" }}>SYNCD</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "880px" }}>
          <div style={{ fontSize: "64px", fontWeight: 800, lineHeight: 1.08, letterSpacing: "-0.03em" }}>
            Watch YouTube, Twitch & Kick together in real time.
          </div>
          <div style={{ fontSize: "28px", color: "#a1a1aa", lineHeight: 1.35 }}>
            Instant watch parties with synced playback, shared queues, live chat & voice. Free, no sign-up.
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: "22px", color: "#71717a" }}>watchalong-room.vercel.app</div>
          <div
            style={{
              backgroundColor: "#c6ff3d",
              color: "#09090b",
              padding: "14px 28px",
              borderRadius: "999px",
              fontSize: "22px",
              fontWeight: 700,
            }}
          >
            Start a Watch Party →
          </div>
        </div>
      </div>
    ),
    size,
  );
}
