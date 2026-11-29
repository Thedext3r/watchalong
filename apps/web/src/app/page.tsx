import { ChevronRight, Crown, Lock, Pause, Shield, SkipBack, SkipForward, ThumbsUp, Users, Volume2 } from "lucide-react";
import Link from "next/link";
import { CreateRoomDialog } from "@/components/home/create-room-dialog";
import { JoinCodeDialog } from "@/components/home/join-code-dialog";
import { LiveRooms } from "@/components/home/live-rooms";
import { Logo } from "@/components/site/logo";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    // overflow-x-clip: the decorative glow behind the product shot must never widen the page.
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <header className="glass sticky top-0 z-40 border-b border-separator/50">
        <div className="mx-auto flex h-12 max-w-5xl items-center justify-between px-5">
          <Logo />
          <nav className="flex items-center gap-1 text-[13px]">
            <Link href="#features" className="hidden rounded-full px-3 py-1.5 text-foreground/80 hover:text-foreground sm:block">
              Features
            </Link>
            <Link href="#live" className="hidden rounded-full px-3 py-1.5 text-foreground/80 hover:text-foreground sm:block">
              Live Now
            </Link>
            <ThemeToggle />
            <CreateRoomDialog>
              <Button size="xs" className="ml-1 px-3">
                Create Room
              </Button>
            </CreateRoomDialog>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="px-5 pt-20 text-center sm:pt-28">
          <h1 className="text-display animate-rise-in mx-auto max-w-4xl text-5xl [animation-delay:80ms] sm:text-7xl lg:text-8xl">
            Watch together.
            <br />
            <span className="text-muted-foreground">Wherever you are.</span>
          </h1>
          <p className="animate-rise-in mx-auto mt-6 max-w-xl text-lg text-pretty text-muted-foreground [animation-delay:160ms] sm:text-xl">
            YouTube with friends, perfectly in sync. Shared queue, live chat and reactions. Free, with nothing to install.
          </p>
          <div className="animate-rise-in mt-9 flex flex-col items-center justify-center gap-4 [animation-delay:240ms] sm:flex-row sm:gap-6">
            <CreateRoomDialog>
              <Button size="xl">Create a Room</Button>
            </CreateRoomDialog>
            <JoinCodeDialog>
              <Button variant="link" className="h-12 text-[17px]">
                Join with a code <ChevronRight className="size-4" />
              </Button>
            </JoinCodeDialog>
          </div>
        </section>

        <section className="animate-rise-in mx-auto mt-16 max-w-5xl px-5 [animation-delay:320ms] sm:mt-20">
          <ProductShot />
        </section>

        {/* Highlights */}
        <section id="features" className="mx-auto max-w-5xl scroll-mt-16 px-5 pt-28">
          <h2 className="text-display max-w-2xl text-4xl sm:text-5xl">
            Everything movie night needs. <span className="text-muted-foreground">Nothing it doesn&apos;t.</span>
          </h2>

          <div className="mt-12 grid gap-5 md:grid-cols-6">
            <Tile className="md:col-span-4" title="Perfectly in sync." body="Press play once and everyone is on the same frame. Each screen quietly corrects itself if it drifts.">
              <SyncVisual />
            </Tile>
            <Tile className="md:col-span-2" title="Reactions that fly." body="Tap an emoji and it floats across everyone's video.">
              <div className="relative flex h-40 items-end justify-center gap-3 text-5xl">
                <span className="animate-bounce [animation-duration:2.2s]">🔥</span>
                <span className="mb-10 animate-bounce [animation-delay:0.4s] [animation-duration:2.6s]">😂</span>
                <span className="animate-bounce [animation-delay:0.8s] [animation-duration:2.4s]">❤️</span>
              </div>
            </Tile>
            <Tile className="md:col-span-3" title="Up Next, decided together." body="Anyone can add videos. Votes decide what plays next, and it starts on its own.">
              <QueueVisual />
            </Tile>
            <Tile className="md:col-span-3" title="Chat like you're on the couch." body="Messages, typing bubbles and mentions, right beside the video.">
              <ChatVisual />
            </Tile>
            <Tile className="md:col-span-3" title="You're the host." body="Lock the remote, make moderators, hand over hosting, or remove someone. If you leave, the room carries on.">
              <div className="mt-2 grid gap-2">
                {[
                  { icon: <Crown className="size-4" />, bg: "#ff9500", t: "Host", d: "Full control" },
                  { icon: <Shield className="size-4" />, bg: "#0a84ff", t: "Moderators", d: "Help run the room" },
                  { icon: <Lock className="size-4" />, bg: "#8e8e93", t: "Lock controls", d: "Only staff can play or pause" },
                ].map((r) => (
                  <div key={r.t} className="flex items-center gap-3 rounded-xl bg-fill/60 px-3 py-2.5 dark:bg-fill">
                    <span className="grid size-7 place-items-center rounded-[7px] text-white" style={{ backgroundColor: r.bg }}>
                      {r.icon}
                    </span>
                    <span className="text-[15px] font-medium">{r.t}</span>
                    <span className="ml-auto text-[13px] text-muted-foreground">{r.d}</span>
                  </div>
                ))}
              </div>
            </Tile>
            <Tile className="md:col-span-3" title="Private by default." body="Rooms are unlisted unless you choose otherwise. Add a password for extra peace of mind.">
              <div className="mt-6 flex flex-col items-center gap-4">
                <div className="grid size-16 place-items-center rounded-2xl bg-gradient-to-b from-[#8e8e93] to-[#636366] text-white shadow-apple">
                  <Lock className="size-7" />
                </div>
                <div className="flex gap-2.5">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <span key={i} className="size-3 rounded-full bg-foreground/80" />
                  ))}
                </div>
              </div>
            </Tile>
          </div>
        </section>

        <LiveRooms />

        {/* Closing call to action */}
        <section className="px-5 pb-28 text-center">
          <h2 className="text-display text-4xl sm:text-6xl">Ready when you are.</h2>
          <p className="mx-auto mt-4 max-w-md text-lg text-muted-foreground">Create a room in seconds and send the link. That&apos;s it.</p>
          <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-6">
            <CreateRoomDialog>
              <Button size="xl">Create a Room</Button>
            </CreateRoomDialog>
            <JoinCodeDialog>
              <Button variant="link" className="h-12 text-[17px]">
                Join with a code <ChevronRight className="size-4" />
              </Button>
            </JoinCodeDialog>
          </div>
        </section>
      </main>

      <footer className="border-t border-separator/50">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            Couch. Created by <span className="font-medium text-foreground">Ayoghee</span>.
          </p>
          <p>Not affiliated with YouTube. Videos play in YouTube&apos;s official embedded player.</p>
        </div>
      </footer>
    </div>
  );
}

function Tile({ title, body, children, className }: { title: string; body: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col overflow-hidden rounded-[28px] bg-card p-7 shadow-apple sm:p-8 ${className ?? ""}`}>
      <h3 className="text-display text-2xl sm:text-[28px]">{title}</h3>
      <p className="mt-2 max-w-md text-[15px] leading-relaxed text-muted-foreground">{body}</p>
      <div className="mt-auto pt-6">{children}</div>
    </div>
  );
}

function SyncVisual() {
  const devices = [
    { who: "Maya", c: "#ff2d55" },
    { who: "Leo", c: "#0a84ff" },
    { who: "Sam", c: "#30d158" },
  ];
  return (
    <div className="grid gap-3">
      {devices.map((d) => (
        <div key={d.who} className="flex items-center gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ backgroundColor: d.c }}>
            {d.who[0]}
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fill-strong">
            <div className="h-full w-[58%] rounded-full bg-foreground" />
          </div>
          <span className="w-12 text-right font-mono text-[13px] text-muted-foreground tabular-nums">41:07</span>
        </div>
      ))}
    </div>
  );
}

function QueueVisual() {
  const items = [
    { t: "Live: Launch Event", v: 5, g: "from-[#0a84ff] to-[#5e5ce6]" },
    { t: "Behind the Scenes", v: 3, g: "from-[#ff9f0a] to-[#ff375f]" },
    { t: "Director's Commentary", v: 1, g: "from-[#30d158] to-[#64d2ff]" },
  ];
  return (
    <div className="grid gap-2">
      {items.map((q, i) => (
        <div key={q.t} className="flex items-center gap-3 rounded-xl bg-fill/60 p-2 dark:bg-fill">
          <div className={`aspect-video w-16 shrink-0 rounded-lg bg-gradient-to-br ${q.g}`} />
          <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{q.t}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
              i === 0 ? "bg-primary text-primary-foreground" : "bg-fill-strong"
            }`}
          >
            <ThumbsUp className="size-3" /> {q.v}
          </span>
        </div>
      ))}
    </div>
  );
}

function ChatVisual() {
  return (
    <div className="flex flex-col gap-1.5 text-[15px]">
      <div className="max-w-[75%] self-start rounded-[18px] bg-bubble-other px-3.5 py-2">this scene 😭</div>
      <div className="max-w-[75%] self-start rounded-[18px] bg-bubble-other px-3.5 py-2">wait, rewind it</div>
      <div className="max-w-[75%] self-end rounded-[18px] bg-primary px-3.5 py-2 text-primary-foreground">already did 😄</div>
      <div className="flex gap-1 self-start rounded-[18px] bg-bubble-other px-3.5 py-3">
        <span className="size-2 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
        <span className="size-2 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
        <span className="size-2 animate-bounce rounded-full bg-muted-foreground" />
      </div>
    </div>
  );
}

/** A macOS-style window showing a room, built from primitives rather than a screenshot. */
function ProductShot() {
  return (
    <div aria-hidden className="relative select-none">
      <div className="pointer-events-none absolute -inset-x-10 -top-10 -bottom-20 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(255,45,85,0.18),transparent_60%)] blur-2xl" />
      <div className="overflow-hidden rounded-[22px] bg-card shadow-apple-lg ring-1 ring-black/5 dark:ring-white/10">
        <div className="flex h-11 items-center gap-2 border-b border-separator/60 px-4">
          <span className="size-3 rounded-full bg-[#ff5f57]" />
          <span className="size-3 rounded-full bg-[#febc2e]" />
          <span className="size-3 rounded-full bg-[#28c840]" />
          <span className="mx-auto text-[13px] font-semibold">Friday Movie Night</span>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Users className="size-3.5" /> 6
          </span>
        </div>
        <div className="grid md:grid-cols-[1fr_260px]">
          <div className="p-3 sm:p-4">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_35%,#5e5ce6_0%,transparent_45%),radial-gradient(circle_at_75%_65%,#ff375f_0%,transparent_45%),radial-gradient(circle_at_60%_20%,#ff9f0a_0%,transparent_35%)] opacity-80" />
              <span className="absolute bottom-20 left-[22%] text-3xl sm:text-4xl">🔥</span>
              <span className="absolute bottom-28 left-[58%] text-3xl sm:text-4xl">😂</span>
              <div className="glass-dark absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl px-4 py-2.5 text-white sm:inset-x-10">
                <SkipBack className="size-4 fill-current" />
                <Pause className="size-5 fill-current" />
                <SkipForward className="size-4 fill-current" />
                <span className="font-mono text-[11px] text-white/80">41:07</span>
                <div className="h-1 flex-1 rounded-full bg-white/25">
                  <div className="h-full w-[58%] rounded-full bg-white" />
                </div>
                <span className="font-mono text-[11px] text-white/60">-1:02:13</span>
                <Volume2 className="hidden size-4 sm:block" />
              </div>
            </div>
            <div className="mt-4 hidden items-center gap-3 sm:flex">
              <div className="h-3 w-56 rounded-full bg-fill-strong" />
              <div className="ml-auto h-3 w-20 rounded-full bg-fill" />
            </div>
          </div>
          <div className="hidden flex-col gap-1.5 border-l border-separator/60 p-4 text-[13px] md:flex">
            <div className="mx-auto mb-2 h-7 w-full rounded-[9px] bg-fill" />
            <span className="ml-2 text-[11px] text-muted-foreground">Maya</span>
            <div className="max-w-[85%] self-start rounded-[16px] bg-bubble-other px-3 py-1.5">this scene 😭</div>
            <span className="mt-1 ml-2 text-[11px] text-muted-foreground">Leo</span>
            <div className="max-w-[85%] self-start rounded-[16px] bg-bubble-other px-3 py-1.5">rewind it, Sam missed it</div>
            <div className="mt-1 max-w-[85%] self-end rounded-[16px] bg-primary px-3 py-1.5 text-primary-foreground">on it</div>
            <span className="mt-1 ml-2 text-[11px] text-muted-foreground">Sam</span>
            <div className="max-w-[85%] self-start rounded-[16px] bg-bubble-other px-3 py-1.5">W be legit</div>
            <span className="mt-1 ml-2 text-[11px] text-muted-foreground">Maya</span>
            <div className="max-w-[85%] self-start rounded-[16px] bg-bubble-other px-3 py-1.5">mar goblin</div>
            <div className="mt-auto h-8 rounded-full bg-fill" />
          </div>
        </div>
      </div>
    </div>
  );
}
