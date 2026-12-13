"use client";

import { LIMITS, canControl as canControlFn, canModerateChat, isStaff as isStaffFn, type RoomSummary } from "@watchalong/shared";
import { Ban, ChevronLeft, Dices, Flag, Hand, Ellipsis, Headphones, LogOut, Maximize, MessageSquare, MessageSquareOff, Monitor, Moon, PanelRightClose, PanelRightOpen, Settings, SkipForward, Sun, UserPlus, WifiOff, X } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LogoMark } from "@/components/site/logo";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useRoom } from "@/hooks/use-room";
import { useVoice } from "@/hooks/use-voice";
import { ApiError, api } from "@/lib/api";
import { getSavedName, loadRoomMemory } from "@/lib/identity";
import { randomName } from "@/lib/random-name";
import { cn } from "@/lib/utils";
import { startLabel } from "@/lib/calendar";
import { AddVideoForm } from "./add-video-form";
import { Lobby } from "./lobby";
import { ChatPanel } from "./chat-panel";
import { MemberAvatar } from "./member-avatar";
import { PeoplePanel } from "./people-panel";
import { UpNext } from "./queue-panel";
import { VoicePanel } from "./voice-panel";
import { ReactionsOverlay } from "./reactions-overlay";
import { SettingsDialog } from "./settings-dialog";
import { ReportDialog } from "./report-dialog";
import { useWatchMode } from "./use-watch-mode";
import { ShareDialog } from "./share-dialog";
import { MediaPlayer } from "./media-player";
import { ProviderTag, VideoThumb } from "./video-thumb";

const noopSubscribe = () => () => {};

type Preview = { kind: "loading" } | { kind: "ready"; room: RoomSummary } | { kind: "missing" } | { kind: "offline"; message: string };
type Tab = "chat" | "queue" | "people";

export function RoomView({ roomId }: { roomId: string }) {
  const router = useRouter();
  const room = useRoom(roomId);
  // Full screen with the chat beside the video (or below it in portrait).
  const { stageRef: watchStageRef, active: watchActive, toggle: watchToggle, exit: watchExit } = useWatchMode();
  const [watchChat, setWatchChat] = useState(true);
  const [watchSeen, setWatchSeen] = useState(0);
  // This device remembers the room, so it can be brought back even if the server lost it.
  const canRestore = useSyncExternalStore(
    noopSubscribe,
    () => !!loadRoomMemory(roomId),
    () => false,
  );
  const { theme, setTheme } = useTheme();
  const [preview, setPreview] = useState<Preview>({ kind: "loading" });
  const [tab, setTabState] = useState<Tab>("chat");
  const [seenMessages, setSeenMessages] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [theater, setTheater] = useState(false);
  const voice = useVoice({
    getSocket: room.getSocket,
    selfId: room.state?.selfId ?? null,
    members: room.state?.members ?? [],
    voiceMode: room.state?.settings.voice ?? "speakers",
    connected: room.connected && room.status === "joined",
  });

  // Let hosts and moderators know when someone asks to speak.
  const handsRef = useRef<Set<string>>(new Set());
  const selfRole = room.self?.role;
  const roomMembers = room.state?.members;
  const grant = room.actions.grant;
  useEffect(() => {
    const raised = new Set((roomMembers ?? []).filter((m) => m.handRaised).map((m) => m.id));
    if (selfRole === "host" || selfRole === "mod") {
      for (const id of raised) {
        if (handsRef.current.has(id)) continue;
        const m = roomMembers?.find((x) => x.id === id);
        if (m)
          toast(`${m.name} wants to speak`, {
            id: `hand-${id}`,
            icon: <Hand className="size-4 text-system-orange" />,
            action: { label: "Let Speak", onClick: () => grant(id, { speaker: true }) },
          });
      }
    }
    handsRef.current = raised;
  }, [roomMembers, selfRole, grant]);

  useEffect(() => {
    let cancelled = false;
    const load = (attempt: number) =>
      api
        .getRoom(roomId)
        .then((r) => !cancelled && setPreview({ kind: "ready", room: r }))
        .catch((e: unknown) => {
          if (cancelled) return;
          if (e instanceof ApiError && e.status === 404) return setPreview({ kind: "missing" });
          // Free hosts sleep when idle; keep retrying while the server wakes up.
          setPreview({ kind: "offline", message: (e as Error).message });
          if (attempt < 6) setTimeout(() => load(attempt + 1), 3000 + attempt * 2000);
        });
    load(0);
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  const s = room.state;
  const chatCount = s?.messages.filter((m) => m.kind !== "system").length ?? 0;
  // Unread = chat messages that arrived since the user last switched tabs.
  const setTab = (next: Tab) => {
    setSeenMessages(chatCount);
    setTabState(next);
  };

  useEffect(() => {
    const name = s?.settings.name ?? (preview.kind === "ready" ? preview.room.name : null);
    if (name) document.title = `${name} · Syncd`;
  }, [s?.settings.name, preview]);

  if (room.status === "kicked") {
    return (
      <Notice
        icon={<Ban className="size-7 text-destructive" />}
        title="You were removed"
        description="A host or moderator removed you from this room, so you can't rejoin it."
      />
    );
  }

  if (room.closedReason) {
    return <Notice icon={<Ban className="size-7 text-label-secondary" />} title="This room was closed" description={room.closedReason} />;
  }

  if (!s || !room.self || room.status === "idle" || room.status === "joining" || room.status === "error") {
    if (preview.kind === "missing" && !canRestore) {
      return (
        <Notice
          icon={<Ban className="size-7 text-label-secondary" />}
          title="This room has closed"
          description="Rooms close automatically 10 minutes after everyone leaves. You can start a new one in seconds."
        />
      );
    }
    return (
      <JoinScreen
        preview={preview}
        busy={room.status === "joining"}
        error={room.joinError}
        needsPassword={room.needsPassword || (preview.kind === "ready" && preview.room.hasPassword)}
        onJoin={room.join}
      />
    );
  }

  const self = room.self;
  const canControl = canControlFn(self.role, s.settings.controls);
  const staff = isStaffFn(self.role);
  const online = s.members.filter((m) => m.online);
  const unread = tab === "chat" && !theater ? 0 : Math.max(0, chatCount - seenMessages);
  const { actions } = room;

  const leave = () => {
    room.leave();
    router.push("/");
  };

  const inVoiceCount = s.members.filter((m) => m.inVoice).length;
  // One chat element, shown in the sidebar or, in watch mode, next to the video.
  const chatPanel = (
    <ChatPanel
      messages={s.messages}
      members={s.members}
      typing={s.typing}
      selfId={s.selfId}
      selfName={self.name}
      canControl={canControl}
      canModerate={canModerateChat(self)}
      chatMuted={self.chatMuted}
      onSend={actions.sendChat}
      onDelete={actions.deleteMessage}
      onTapback={actions.tapback}
      onTyping={actions.setTyping}
      onReact={actions.react}
      onPlay={actions.load}
      onQueue={actions.enqueue}
      onSkip={actions.skip}
    />
  );
  const upNext = (layout: "shelf" | "list") => (
    <UpNext
      layout={layout}
      queue={s.queue}
      selfId={s.selfId}
      canControl={canControl}
      isStaff={staff}
      onVote={actions.vote}
      onRemove={actions.removeFromQueue}
      onPlayNow={actions.playNow}
      onClear={actions.clearQueue}
    />
  );

  const unreadBadge =
    unread > 0 ? (
      <span className="rounded-full bg-system-red px-1.5 text-[10px] leading-4 font-bold text-white tabular-nums">
        {unread > 99 ? "99+" : unread}
      </span>
    ) : null;

  const lobby = !!s.settings.schedule && s.settings.schedule.startedAt === null;
  const subtitle = [
    lobby ? `Starts ${startLabel(s.settings.schedule!.at)}` : `${online.length} watching`,
    s.settings.hasPassword ? "Password" : s.settings.visibility === "public" ? "Public" : "Private",
  ].join(" · ");

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      {/* Title bar */}
      <header className="glass relative z-30 grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-separator/60 px-2 sm:px-4">
        <div className="flex items-center gap-1">
          <Button asChild variant="link" size="sm" className="px-1.5 text-[15px] font-normal hover:no-underline">
            <Link href="/" aria-label="Home">
              <ChevronLeft className="size-5" />
              <LogoMark className="size-6 sm:hidden" />
              <span className="hidden sm:inline">Home</span>
            </Link>
          </Button>
        </div>

        <div className="min-w-0 text-center">
          <h1 className="truncate text-[15px] leading-tight font-semibold">{s.settings.name}</h1>
          <p className="flex items-center justify-center gap-1 truncate text-[11px] text-label-secondary">
            {room.status === "reconnecting" ? (
              <span className="inline-flex items-center gap-1 text-system-orange">
                <WifiOff className="size-3" /> Reconnecting…
              </span>
            ) : (
              subtitle
            )}
          </p>
        </div>

        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setTab("people")}
            className="hidden items-center -space-x-1.5 rounded-full p-0.5 md:flex"
            aria-label={`${online.length} watching`}
          >
            {online.slice(0, 3).map((m) => (
              <MemberAvatar key={m.id} name={m.name} color={m.color} size="sm" className="ring-2 ring-background" />
            ))}
            {online.length > 3 && (
              <span className="grid size-6 place-items-center rounded-full bg-fill-strong text-[10px] font-semibold ring-2 ring-background">
                +{online.length - 3}
              </span>
            )}
          </button>
          <Button
            size="sm"
            variant="secondary"
            className="hidden lg:inline-flex"
            onClick={() => setTheater((t) => !t)}
            title={theater ? "Show sidebar" : "Theater mode (wider player)"}
          >
            {theater ? <PanelRightOpen /> : <PanelRightClose />}
            <span>{theater ? "Show Chat" : "Theater"}</span>
            {theater && unread > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground">
                {Math.min(99, unread)}
              </span>
            )}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setReportOpen(true)}>
            <Flag /> <span className="hidden sm:inline">Report</span>
          </Button>
          <Button size="sm" variant="tinted" onClick={() => setShareOpen(true)}>
            <UserPlus /> <span className="hidden sm:inline">Invite</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-sm" variant="secondary" aria-label="More">
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {self.role === "host" && (
                <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                  <Settings /> Room Settings…
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setReportOpen(true)}>
                <Flag /> Report an Issue…
              </DropdownMenuItem>
              {canControl && s.playback.video && (
                <DropdownMenuItem onSelect={actions.skip}>
                  <SkipForward /> {s.queue.length ? "Play Next Video" : "Stop Video"}
                </DropdownMenuItem>
              )}
              {s.playback.video && (
                <DropdownMenuItem onSelect={watchToggle}>
                  <Maximize /> Full Screen with Chat
                </DropdownMenuItem>
              )}
              {(self.role === "host" || !!s.playback.video) && <DropdownMenuSeparator />}
              <DropdownMenuLabel className="text-xs text-label-secondary">Appearance</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
                <DropdownMenuRadioItem value="light">
                  <Sun /> Light
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">
                  <Moon /> Dark
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">
                  <Monitor /> Automatic
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={leave}>
                <LogOut /> Leave Room
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Stage */}
        {/* Narrow windows (phones, split screen) stack the player over the chat. Cap the
            player side so the chat and its message box always stay on screen. */}
        <main className="scrollbar-thin flex shrink-0 flex-col max-lg:max-h-[calc((100dvh-3.5rem)*0.6)] max-lg:overflow-y-auto lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <div
            className={cn(
              "mx-auto flex w-full flex-col gap-2 sm:gap-5 sm:p-5 lg:p-6",
              theater ? "max-w-[min(100%,calc((100dvh-6rem)*16/9))]" : "max-w-[min(100%,calc((100dvh-9rem)*16/9))]",
            )}
          >
            {/* Watch mode: this stage fills the screen with the video and the chat together. */}
            <div ref={watchStageRef} className={cn(watchActive && "fixed inset-0 z-50 flex bg-black portrait:flex-col")}>
            <div className={cn(watchActive && "relative grid min-h-0 min-w-0 flex-1 place-items-center [container-type:size]")}>
            {/* Phones: the video runs edge to edge, like the YouTube app. */}
            <div
              className={cn(
                "relative max-sm:*:first:rounded-none max-sm:*:first:shadow-none",
                watchActive && "w-[min(100cqw,calc(100cqh*16/9))] *:first:rounded-none *:first:shadow-none",
              )}
            >
              {lobby ? (
                <Lobby
                  schedule={s.settings.schedule!}
                  roomName={s.settings.name}
                  roomUrl={typeof window === "undefined" ? "" : `${window.location.origin}/r/${roomId}`}
                  waiting={online.length}
                  isHost={self.role === "host"}
                  onStart={actions.startParty}
                />
              ) : (
              <MediaPlayer
                playback={s.playback}
                serverNow={room.serverNow}
                canControl={self.role === "host"}
                isHost={self.role === "host"}
                onPlay={actions.play}
                onPause={actions.pause}
                onSeek={actions.seek}
                onRate={actions.setRate}
                onCaptions={actions.setCaptions}
                onEnded={actions.ended}
              onLive={actions.live}
                onSkip={actions.skip}
                hasQueue={s.queue.length > 0}
                fullscreen={watchActive}
                onToggleFullscreen={watchToggle}
              />
              )}
              <ReactionsOverlay reactions={room.reactions} />
            </div>
            {watchActive && (
              <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-30 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (watchChat) setWatchSeen(chatCount);
                    setWatchChat((v) => !v);
                  }}
                  aria-label={watchChat ? "Hide chat" : "Show chat"}
                  className="glass-dark relative grid size-10 place-items-center rounded-full text-white"
                >
                  {watchChat ? <MessageSquareOff className="size-[18px]" /> : <MessageSquare className="size-[18px]" />}
                  {!watchChat && chatCount > watchSeen && (
                    <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] leading-5 font-semibold text-primary-foreground">
                      {Math.min(99, chatCount - watchSeen)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={watchExit}
                  aria-label="Exit full screen"
                  className="glass-dark grid size-10 place-items-center rounded-full text-white"
                >
                  <X className="size-[18px]" />
                </button>
              </div>
            )}
            </div>
            {watchActive && watchChat && (
              // Always dark next to the video, like YouTube in full screen (`dark` re-scopes the theme tokens).
              <div className="dark flex min-h-0 flex-col bg-background text-foreground portrait:h-[45dvh] portrait:border-t portrait:border-white/10 landscape:w-[min(360px,42vw)] landscape:border-l landscape:border-white/10">
                {chatPanel}
              </div>
            )}
            </div>

            <div className="grid gap-4 max-lg:gap-0">
              {s.playback.video && (
                <div className="min-w-0 max-sm:px-3">
                  <p className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-label-secondary uppercase max-lg:hidden">
                    Now Playing <ProviderTag video={s.playback.video} />
                  </p>
                  {/* Phones and narrow windows: one line, so the chat gets the room. */}
                  <h2
                    className="text-display mt-1 line-clamp-2 text-xl sm:text-2xl max-lg:mt-0 max-lg:line-clamp-1 max-lg:text-[15px] max-lg:font-semibold max-lg:tracking-normal"
                    title={s.playback.video.title}
                  >
                    {s.playback.video.title}
                  </h2>
                  {s.playback.video.author && <p className="mt-0.5 text-[15px] text-muted-foreground max-lg:hidden">{s.playback.video.author}</p>}
                </div>
              )}
              <div className="hidden lg:block">
                <AddVideoForm onPlayNow={actions.load} onQueue={actions.enqueue} disabled={!canControl} queueOnly={lobby} />
              </div>
            </div>

            <div className="hidden lg:block">{upNext("shelf")}</div>
          </div>
        </main>

        {/* Sidebar */}
        <aside
          className={cn(
            "flex min-h-0 flex-1 flex-col max-lg:min-h-[calc((100dvh-3.5rem)*0.4)] max-lg:overflow-y-auto border-t border-separator/60 bg-card/60 lg:min-h-0 lg:w-[360px] lg:flex-none lg:border-t-0 lg:border-l xl:w-[380px]",
            theater && "lg:hidden",
          )}
        >
          <div className="grid gap-2.5 px-3 pt-3 pb-2 max-lg:gap-2 max-lg:pt-2">
            <div className={cn(!voice.joined && "max-lg:hidden")}>
              <VoicePanel voice={voice} members={s.members} voiceMode={s.settings.voice} />
            </div>
            {/* Desktop shows Up Next under the player, so the sidebar only needs two segments. */}
            <SegmentedControl
              aria-label="Sidebar"
              className="hidden lg:grid"
              value={tab === "queue" ? "chat" : tab}
              onValueChange={(v) => setTab(v)}
              items={[
                { value: "chat", label: "Chat", badge: unreadBadge },
                { value: "people", label: `People · ${online.length}` },
              ]}
            />
            <div className="flex items-center gap-2 lg:hidden">
              <SegmentedControl
                aria-label="Sidebar"
                className="min-w-0 flex-1"
                value={tab}
                onValueChange={(v) => setTab(v)}
                items={[
                  { value: "chat", label: "Chat", badge: unreadBadge },
                  { value: "queue", label: s.queue.length ? `Up Next · ${s.queue.length}` : "Up Next" },
                  { value: "people", label: `People · ${online.length}` },
                ]}
              />
              {!voice.joined && (
                <button
                  type="button"
                  onClick={voice.join}
                  disabled={voice.joining}
                  aria-label={inVoiceCount ? `Join voice (${inVoiceCount} talking)` : "Join voice"}
                  className="relative grid size-9 shrink-0 place-items-center rounded-full bg-system-green text-white transition-transform duration-200 ease-apple active:scale-90 disabled:opacity-60"
                >
                  <Headphones className="size-[18px]" />
                  {inVoiceCount > 0 && (
                    <span className="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-background px-1 text-[10px] leading-4 font-semibold text-foreground ring-1 ring-separator">
                      {inVoiceCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className={cn("flex min-h-0 flex-1 flex-col", tab !== "chat" && tab !== "queue" && "hidden", tab === "queue" && "lg:flex", tab === "queue" && "max-lg:hidden")}>
            {!watchActive && chatPanel}
          </div>
          {tab === "queue" && (
            <div className="flex min-h-0 flex-1 flex-col lg:hidden">
              {canControl && (
                <div className="px-3 pb-2">
                  <AddVideoForm onPlayNow={actions.load} onQueue={actions.enqueue} disabled={false} queueOnly={lobby} />
                </div>
              )}
              {upNext("list")}
            </div>
          )}
          {tab === "people" && (
            <PeoplePanel
              members={s.members}
              self={self}
              voiceMode={s.settings.voice}
              speaking={voice.speaking}
              onKick={actions.kick}
              onRole={actions.setRole}
              onTransfer={actions.transferHost}
              onGrant={actions.grant}
              onChatMute={actions.chatMute}
            />
          )}
        </aside>
      </div>

      <ShareDialog
        roomId={roomId}
        roomName={s.settings.name}
        hasPassword={s.settings.hasPassword}
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
      <ReportDialog
        roomId={roomId}
        roomName={s.settings.name}
        reporterName={self.name}
        open={reportOpen}
        onOpenChange={setReportOpen}
      />
      {self.role === "host" && (
        <SettingsDialog settings={s.settings} onSave={actions.updateSettings} open={settingsOpen} onOpenChange={setSettingsOpen} />
      )}
    </div>
  );
}

function JoinScreen({
  preview,
  busy,
  error,
  needsPassword,
  onJoin,
}: {
  preview: Preview;
  busy: boolean;
  error: string | null;
  needsPassword: boolean;
  onJoin: (name: string, password?: string) => void;
}) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  /** Spins the dice icon once per roll. */
  const [rolls, setRolls] = useState(0);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Read the remembered name after hydration; this screen is server-rendered, so a
    // lazy initializer reading localStorage would mismatch the server HTML.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(getSavedName());
    nameRef.current?.focus();
  }, []);

  const valid = name.trim().length >= LIMITS.nameMin;
  const r = preview.kind === "ready" ? preview.room : null;

  return (
    <div className="relative flex min-h-dvh flex-col">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[60vh] bg-[radial-gradient(ellipse_at_top,rgba(198,255,61,0.07),transparent_65%)]" />
      <header className="flex h-12 items-center justify-between px-3">
        <Button asChild variant="link" size="sm" className="px-1.5 text-[15px] font-normal hover:no-underline">
          <Link href="/">
            <ChevronLeft className="size-5" /> Home
          </Link>
        </Button>
        <ThemeToggle />
      </header>

      <div className="grid flex-1 place-items-center px-5 pb-16">
        <div className="animate-rise-in flex w-full max-w-sm flex-col items-center text-center">
          {r?.nowPlaying ? (
            <VideoThumb video={r.nowPlaying} lazy={false} className="mb-7 aspect-video w-full rounded-2xl shadow-apple-lg" />
          ) : (
            <LogoMark className="mb-6 size-20 shadow-apple-lg" />
          )}

          {r ? (
            <>
              <p className="text-[15px] text-muted-foreground">You&apos;re invited to</p>
              <h1 className="text-display mt-1 text-3xl text-balance [overflow-wrap:anywhere]">{r.name}</h1>
              <p className="mt-2 text-[15px] text-muted-foreground">
                {r.memberCount === 0
                  ? "No one's here yet. You'll be the host."
                  : `${r.memberCount} ${r.memberCount === 1 ? "person is" : "people are"} watching${r.nowPlaying ? "" : " now"}.`}
              </p>
              {r.nowPlaying && <p className="mt-1 line-clamp-1 text-[13px] text-label-secondary">Now playing: {r.nowPlaying.title}</p>}
              {r.schedule && r.schedule.startedAt === null && (
                <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-link/12 px-3 py-1 text-[13px] font-semibold text-link">
                  Starts {startLabel(r.schedule.at)}
                </p>
              )}
            </>
          ) : preview.kind === "missing" ? (
            <>
              <h1 className="text-display text-3xl">Pick up where you left off</h1>
              <p className="mt-2 text-[15px] text-muted-foreground">
                The server restarted and lost this room. Join to bring it back with the same video and queue.
              </p>
            </>
          ) : preview.kind === "offline" ? (
            <>
              <h1 className="text-display text-3xl">Connecting…</h1>
              <p className="mt-2 text-[15px] text-muted-foreground">{preview.message}</p>
            </>
          ) : (
            <>
              <div className="h-4 w-28 animate-pulse rounded-full bg-fill" />
              <div className="mt-3 h-8 w-56 animate-pulse rounded-full bg-fill" />
            </>
          )}

          <form
            className="mt-8 grid w-full gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) onJoin(name.trim(), needsPassword ? password : undefined);
            }}
          >
            <div className="relative">
              <Input
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={LIMITS.nameMax}
                placeholder="Your name"
                aria-label="Your name"
                autoComplete="nickname"
                className="h-12 rounded-2xl px-12 text-center text-[17px]"
              />
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Random name"
                    onClick={() => {
                      setName(randomName(name));
                      setRolls((n) => n + 1);
                      nameRef.current?.focus();
                    }}
                    className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-fill hover:text-foreground"
                  >
                    <Dices
                      className="size-5 transition-transform duration-500 ease-apple"
                      style={{ transform: `rotate(${rolls * 360}deg)` }}
                    />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Random name</TooltipContent>
              </Tooltip>
            </div>
            {needsPassword && (
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={LIMITS.passwordMax}
                placeholder="Room password"
                aria-label="Room password"
                autoComplete="current-password"
                className="h-12 rounded-2xl text-center text-[17px]"
              />
            )}
            <p className={cn("min-h-5 text-sm text-destructive", !error && "invisible")} role="alert">
              {error}
            </p>
            <Button type="submit" size="xl" disabled={!valid || busy || (preview.kind !== "ready" && preview.kind !== "missing")} className="w-full">
              {busy ? "Joining…" : "Join"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

function Notice({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="grid min-h-dvh place-items-center px-5">
      <div className="animate-rise-in flex max-w-sm flex-col items-center text-center">
        <div className="mb-5 grid size-16 place-items-center rounded-[22%] bg-fill">{icon}</div>
        <h1 className="text-display text-2xl">{title}</h1>
        <p className="mt-2 text-[15px] text-muted-foreground">{description}</p>
        <Button asChild size="lg" className="mt-7">
          <Link href="/">Back to Home</Link>
        </Button>
      </div>
    </div>
  );
}
