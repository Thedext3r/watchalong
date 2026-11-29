/** Base URL of the realtime server (Socket.IO + small REST API). */
export const SERVER_URL = (process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:4000").replace(/\/$/, "");
