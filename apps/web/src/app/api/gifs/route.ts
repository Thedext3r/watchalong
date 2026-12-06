import { NextResponse } from "next/server";

export interface GifItem {
  id: string;
  url: string;
  preview: string;
  title: string;
  tags: string[];
}

const BUILTIN_GIFS: GifItem[] = [
  { id: "l0MYt5jPR6QX5pnqM", url: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/200w.gif", preview: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/200w.gif", title: "Popcorn watching", tags: ["popcorn", "watch", "movie", "ready"] },
  { id: "3o7abKhOpu0NwenH3O", url: "https://media.giphy.com/media/3o7abKhOpu0NwenH3O/200w.gif", preview: "https://media.giphy.com/media/3o7abKhOpu0NwenH3O/200w.gif", title: "Thumbs up nice", tags: ["yes", "nice", "good", "thumbs", "gg"] },
  { id: "26u4cqiYI30juCOGY", url: "https://media.giphy.com/media/26u4cqiYI30juCOGY/200w.gif", preview: "https://media.giphy.com/media/26u4cqiYI30juCOGY/200w.gif", title: "Celebration win", tags: ["win", "gg", "party", "hype", "lets go"] },
  { id: "l3q2K5jinAlChoCLS", url: "https://media.giphy.com/media/l3q2K5jinAlChoCLS/200w.gif", preview: "https://media.giphy.com/media/l3q2K5jinAlChoCLS/200w.gif", title: "Wait what shocked", tags: ["what", "shocked", "bruh", "wait", "confused"] },
  { id: "3oz8xIsloV7zOmt81G", url: "https://media.giphy.com/media/3oz8xIsloV7zOmt81G/200w.gif", preview: "https://media.giphy.com/media/3oz8xIsloV7zOmt81G/200w.gif", title: "Applause clap", tags: ["clap", "applause", "gg", "bravo", "respect"] },
  { id: "13hxeOYjoTWtK8", url: "https://media.giphy.com/media/13hxeOYjoTWtK8/200w.gif", preview: "https://media.giphy.com/media/13hxeOYjoTWtK8/200w.gif", title: "Laughing lol", tags: ["lol", "laugh", "haha", "funny", "lmao"] },
  { id: "26ufdipQqU2lhNA4g", url: "https://media.giphy.com/media/26ufdipQqU2lhNA4g/200w.gif", preview: "https://media.giphy.com/media/26ufdipQqU2lhNA4g/200w.gif", title: "Mind blown", tags: ["mind", "blown", "omg", "wow", "crazy"] },
  { id: "3oriO0OEd9QIDdllqo", url: "https://media.giphy.com/media/3oriO0OEd9QIDdllqo/200w.gif", preview: "https://media.giphy.com/media/3oriO0OEd9QIDdllqo/200w.gif", title: "Aww cute heart", tags: ["love", "cute", "heart", "aww"] },
  { id: "l0HlvtIPzPdt2usKs", url: "https://media.giphy.com/media/l0HlvtIPzPdt2usKs/200w.gif", preview: "https://media.giphy.com/media/l0HlvtIPzPdt2usKs/200w.gif", title: "Oh no sip", tags: ["tea", "awkward", "oof", "bruh"] },
  { id: "3oEjI6SIIHBdRxXI40", url: "https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/200w.gif", preview: "https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/200w.gif", title: "Loading wait", tags: ["wait", "loading", "lag", "buffering"] },
  { id: "26BRzozg4TCBXv6QU", url: "https://media.giphy.com/media/26BRzozg4TCBXv6QU/200w.gif", preview: "https://media.giphy.com/media/26BRzozg4TCBXv6QU/200w.gif", title: "Cheers toast", tags: ["cheers", "hype", "party", "happy"] },
  { id: "l46Cy1rHbQ92uuLXa", url: "https://media.giphy.com/media/l46Cy1rHbQ92uuLXa/200w.gif", preview: "https://media.giphy.com/media/l46Cy1rHbQ92uuLXa/200w.gif", title: "High five", tags: ["gg", "nice", "yes", "team"] },
  { id: "3o7TKMt1VVNkHV2PaE", url: "https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/200w.gif", preview: "https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/200w.gif", title: "Sad rip", tags: ["rip", "sad", "f", "cry", "no"] },
  { id: "3o6fJ1BM7R2EBRDnxK", url: "https://media.giphy.com/media/3o6fJ1BM7R2EBRDnxK/200w.gif", preview: "https://media.giphy.com/media/3o6fJ1BM7R2EBRDnxK/200w.gif", title: "Congrats fire", tags: ["fire", "congrats", "win", "lets go"] },
];

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().slice(0, 60);

  const giphyKey = process.env.GIPHY_API_KEY;
  if (giphyKey) {
    try {
      const endpoint = q
        ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(q)}&limit=18&rating=pg-13`
        : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=18&rating=pg-13`;
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: { id: string; title?: string; images?: { fixed_width?: { url?: string }; fixed_width_small?: { url?: string } } }[];
        };
        const items: GifItem[] = (json.data ?? [])
          .filter((g) => g.images?.fixed_width?.url)
          .map((g) => ({
            id: g.id,
            url: g.images!.fixed_width!.url!,
            preview: g.images?.fixed_width_small?.url || g.images!.fixed_width!.url!,
            title: g.title || "GIF",
            tags: [],
          }));
        if (items.length > 0) return NextResponse.json({ gifs: items });
      }
    } catch {
      /* fall back to built-in */
    }
  }

  const tenorKey = process.env.TENOR_API_KEY;
  if (tenorKey) {
    try {
      const endpoint = q
        ? `https://tenor.googleapis.com/v2/search?key=${encodeURIComponent(tenorKey)}&q=${encodeURIComponent(q)}&limit=18&media_filter=tinygif`
        : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(tenorKey)}&limit=18&media_filter=tinygif`;
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const json = (await res.json()) as {
          results?: { id: string; content_description?: string; media_formats?: { tinygif?: { url?: string } } }[];
        };
        const items: GifItem[] = (json.results ?? [])
          .filter((g) => g.media_formats?.tinygif?.url)
          .map((g) => ({
            id: g.id,
            url: g.media_formats!.tinygif!.url!,
            preview: g.media_formats!.tinygif!.url!,
            title: g.content_description || "GIF",
            tags: [],
          }));
        if (items.length > 0) return NextResponse.json({ gifs: items });
      }
    } catch {
      /* fall back to built-in */
    }
  }

  const needle = q.toLowerCase();
  const filtered = needle
    ? BUILTIN_GIFS.filter((g) => g.title.toLowerCase().includes(needle) || g.tags.some((t) => t.includes(needle)))
    : BUILTIN_GIFS;

  return NextResponse.json({ gifs: filtered });
}
