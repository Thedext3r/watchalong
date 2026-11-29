"use client";

import { LIMITS, REACTIONS, TAPBACKS, type ChatMessage, type Member } from "@watchalong/shared";
import { ArrowUp, ChevronDown, Reply, SmilePlus, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { clockTime } from "@/lib/format";
import { activeTag, renderMentions, tags } from "@/lib/mentions";
import { cn } from "@/lib/utils";
import { MemberAvatar } from "./member-avatar";

export const SLASH_COMMANDS = [
  { cmd: "/me", args: "<action>", desc: "Describe an action" },
  { cmd: "/shrug", args: "[text]", desc: "Add ¯\\_(ツ)_/¯" },
  { cmd: "/play", args: "<link>", desc: "Play a video now" },
  { cmd: "/queue", args: "<link>", desc: "Add to Up Next" },
  { cmd: "/skip", args: "", desc: "Play the next video" },
  { cmd: "/help", args: "", desc: "Show all commands" },
] as const;

interface Props {
  messages: ChatMessage[];
  members: Member[];
  typing: string[];
  selfId: string;
  selfName: string;
  canControl: boolean;
  /** Host, moderators and chat moderators can delete anyone's message. */
  canModerate: boolean;
  chatMuted: boolean;
  onSend: (text: string, kind?: "chat" | "me", replyTo?: string) => Promise<boolean>;
  onDelete: (messageId: string) => void;
  onTapback: (messageId: string, emoji: string) => void;
  onTyping: (typing: boolean) => void;
  onReact: (emoji: string) => void;
  onPlay: (url: string) => Promise<boolean>;
  onQueue: (url: string) => Promise<boolean>;
  onSkip: () => void;
}

/** Messages from the same person within this window share one bubble group. */
const GROUP_WINDOW_MS = 3 * 60_000;
/** Show a centered timestamp when this much time passes between messages. */
const TIME_GAP_MS = 15 * 60_000;

export function ChatPanel({
  messages,
  members,
  typing,
  selfId,
  selfName,
  canControl,
  canModerate,
  chatMuted,
  onSend,
  onDelete,
  onTapback,
  onTyping,
  onReact,
  onPlay,
  onQueue,
  onSkip,
}: Props) {
  const [text, setText] = useState("");
  const [atBottom, setAtBottom] = useState(true);
  const [localNotes, setLocalNotes] = useState<ChatMessage[]>([]);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Message whose Tapback picker is open. */
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Caret position, so we know which @-tag is being typed. */
  const [caret, setCaret] = useState(0);
  const [tagIdx, setTagIdx] = useState(0);
  /** "@" position whose picker the user dismissed with Escape. */
  const [dismissedTag, setDismissedTag] = useState<number | null>(null);

  const startReply = (m: ChatMessage) => {
    setReplyTo(m);
    setActiveId(null);
    inputRef.current?.focus();
  };

  /** Scroll to a quoted message and flash it. */
  const jumpTo = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return toast("That message is no longer in the chat history.");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.animate([{ backgroundColor: "color-mix(in srgb, var(--primary) 18%, transparent)" }, { backgroundColor: "transparent" }], {
      duration: 1400,
      easing: "ease-out",
    });
  };
  const lastTypingSent = useRef(0);

  const all = [...messages, ...localNotes].sort((a, b) => a.ts - b.ts);

  // Stay pinned to the newest message unless the user scrolled up to read.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
  }, [all.length, typing.length, atBottom]);

  useEffect(() => () => onTyping(false), [onTyping]);

  // Notify when someone tags you in a new message (not for history loaded on join).
  const lastNotified = useRef<string | null>(null);
  useEffect(() => {
    const latest = messages[messages.length - 1];
    if (!latest) return;
    if (lastNotified.current === null) {
      lastNotified.current = latest.id;
      return;
    }
    const idx = messages.findIndex((m) => m.id === lastNotified.current);
    const fresh = idx >= 0 ? messages.slice(idx + 1) : [latest];
    lastNotified.current = latest.id;
    for (const m of fresh) {
      if (m.kind !== "chat" || m.deleted || m.memberId === selfId || !tags(m.text, selfName)) continue;
      if (!atBottom || document.visibilityState !== "visible") {
        toast(`${m.name} tagged you`, { description: m.text.length > 90 ? `${m.text.slice(0, 90)}…` : m.text });
      }
    }
  }, [messages, selfId, selfName, atBottom]);

  const onScroll = () => {
    const el = listRef.current;
    if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
  };

  const note = (t: string) =>
    setLocalNotes((n) => [
      ...n.slice(-10),
      { id: `local-${Date.now()}`, kind: "system", memberId: null, name: "", color: "", text: t, ts: Date.now() },
    ]);

  const handleChange = (v: string, caretPos: number) => {
    setText(v);
    setCaret(caretPos);
    setTagIdx(0);
    const now = Date.now();
    if (v.trim() && now - lastTypingSent.current > 2500) {
      lastTypingSent.current = now;
      onTyping(true);
    } else if (!v.trim() && lastTypingSent.current) {
      lastTypingSent.current = 0;
      onTyping(false);
    }
  };

  const submit = async () => {
    const raw = text.trim();
    if (!raw) return;
    lastTypingSent.current = 0;
    // Clear right away; restore only if sending fails and the field is still empty.
    const sendAndClear = async (body: string, kind: "chat" | "me" = "chat") => {
      const reply = kind === "chat" ? replyTo?.id : undefined;
      setText("");
      setReplyTo(null);
      const ok = await onSend(body, kind, reply);
      if (!ok) setText((cur) => cur || raw);
      return ok;
    };
    const clearAfter = async (p: Promise<boolean>) => {
      const ok = await p;
      if (ok) setText((cur) => (cur.trim() === raw ? "" : cur));
    };

    if (raw.startsWith("/") && !raw.startsWith("//")) {
      const [cmd, ...rest] = raw.split(" ");
      const arg = rest.join(" ").trim();
      const needsControl = () => {
        if (!canControl) toast.error("The host has the remote right now.");
        return canControl;
      };
      switch (cmd.toLowerCase()) {
        case "/me":
          if (!arg) return toast.error("Try: /me waves");
          await sendAndClear(arg, "me");
          return;
        case "/shrug":
          await sendAndClear(`${arg} ¯\\_(ツ)_/¯`.trim());
          return;
        case "/play":
          if (!arg) return toast.error("Try: /play followed by a YouTube link");
          if (needsControl()) await clearAfter(onPlay(arg));
          return;
        case "/queue":
          if (!arg) return toast.error("Try: /queue followed by a YouTube link");
          if (needsControl()) await clearAfter(onQueue(arg));
          return;
        case "/skip":
          if (needsControl()) {
            onSkip();
            setText("");
          }
          return;
        case "/help":
          note(SLASH_COMMANDS.map((c) => `${c.cmd} ${c.args}  ${c.desc}`).join("\n"));
          setText("");
          return;
        default:
          return toast.error(`Unknown command ${cmd}. Type /help to see them all.`);
      }
    }
    setAtBottom(true);
    await sendAndClear(raw.startsWith("//") ? raw.slice(1) : raw);
  };

  const typingIds = typing.filter((id) => id !== selfId);
  const typingNames = typingIds.map((id) => members.find((m) => m.id === id)?.name).filter(Boolean) as string[];

  const showCommands = text.startsWith("/") && !text.includes(" ");
  const matching = SLASH_COMMANDS.filter((c) => c.cmd.startsWith(text.toLowerCase()));
  const memberNames = members.map((m) => m.name);
  const nameOf = new Map(members.map((m) => [m.id, m.name]));
  /** For each message: how many replies it has and the latest one, for the "1 Reply" link. */
  const replyIndex = new Map<string, { count: number; last: string }>();
  for (const m of all) {
    if (!m.replyTo || m.deleted) continue;
    const r = replyIndex.get(m.replyTo.id);
    replyIndex.set(m.replyTo.id, { count: (r?.count ?? 0) + 1, last: m.id });
  }

  // @-tag picker
  const tag = !showCommands ? activeTag(text, caret) : null;
  const tagCandidates =
    tag && tag.start !== dismissedTag
      ? members
          .filter((m) => m.id !== selfId && m.name.toLowerCase().startsWith(tag.query.toLowerCase()))
          .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))
          .slice(0, 6)
      : [];
  const tagOpen = tagCandidates.length > 0;

  const pickTag = (name: string) => {
    if (!tag) return;
    const before = text.slice(0, tag.start);
    const after = text.slice(caret).replace(/^\S*/, "");
    const inserted = `@${name} `;
    const next = (before + inserted + after.replace(/^\s+/, "")).slice(0, LIMITS.chatMax);
    const pos = Math.min(next.length, before.length + inserted.length);
    setText(next);
    setCaret(pos);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(pos, pos);
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          ref={listRef}
          onScroll={onScroll}
          className="scrollbar-thin absolute inset-0 overflow-y-auto overscroll-contain px-3 pt-3 pb-2"
          role="log"
          aria-live="polite"
        >
          {all.length === 0 && (
            <div className="grid h-full place-items-center px-6 text-center">
              <div>
                <p className="text-[15px] font-semibold">No messages yet</p>
                <p className="mt-1 text-[13px] text-label-secondary">Say hello, or type / for commands.</p>
              </div>
            </div>
          )}

          {all.map((m, i) => {
            const prev = all[i - 1];
            const next = all[i + 1];
            const showTime = !prev || m.ts - prev.ts > TIME_GAP_MS;
            const timeStamp = showTime && (
              <p className="my-3 text-center text-[11px] font-medium text-label-secondary">{clockTime(m.ts)}</p>
            );

            if (m.kind === "system") {
              return (
                <div key={m.id}>
                  {timeStamp}
                  <p className="mx-auto my-2 max-w-[85%] text-center text-[11px] leading-snug whitespace-pre-line text-label-secondary">
                    {m.text}
                  </p>
                </div>
              );
            }
            if (m.kind === "me") {
              return (
                <div key={m.id}>
                  {timeStamp}
                  <p className="my-2 text-center text-[13px] text-label-secondary italic">
                    <span className="font-semibold not-italic" style={{ color: m.color }}>
                      {m.name}
                    </span>{" "}
                    {m.text}
                  </p>
                </div>
              );
            }

            const sameAsPrev =
              !showTime &&
              !m.replyTo &&
              prev?.kind === "chat" &&
              prev.memberId === m.memberId &&
              m.ts - prev.ts < GROUP_WINDOW_MS;
            const sameAsNext =
              next?.kind === "chat" &&
              !next.replyTo &&
              next.memberId === m.memberId &&
              next.ts - m.ts < GROUP_WINDOW_MS &&
              next.ts - m.ts <= TIME_GAP_MS;
            const mine = m.memberId === selfId;
            const canDelete = !m.deleted && (mine || canModerate);
            const replies = replyIndex.get(m.id);
            const taps = Object.entries(m.reactions ?? {})
              .filter(([, ids]) => ids.length > 0)
              .sort((a, b) => b[1].length - a[1].length);
            const tapTotal = taps.reduce((n, [, ids]) => n + ids.length, 0);
            const myTap = taps.find(([, ids]) => ids.includes(selfId))?.[0];
            const tapTitle = taps
              .map(([e, ids]) => `${e} ${ids.map((id) => (id === selfId ? "You" : (nameOf.get(id) ?? "Someone"))).join(", ")}`)
              .join("  ·  ");

            const actionBtn =
              "grid size-7 place-items-center rounded-full text-label-secondary transition-colors hover:bg-accent hover:text-foreground";
            const actions = !m.deleted && (
              <div
                className={cn(
                  "flex shrink-0 items-center gap-0.5 self-center opacity-0 transition-opacity duration-150 group-hover/msg:opacity-100 group-focus-within/msg:opacity-100",
                  (activeId === m.id || pickerFor === m.id) && "opacity-100",
                  mine && "order-first",
                )}
              >
                <button
                  type="button"
                  onClick={() => setPickerFor((id) => (id === m.id ? null : m.id))}
                  aria-label="Add a Tapback"
                  aria-expanded={pickerFor === m.id}
                  className={actionBtn}
                >
                  <SmilePlus className="size-3.5" />
                </button>
                <button type="button" onClick={() => startReply(m)} aria-label={`Reply to ${m.name}`} className={actionBtn}>
                  <Reply className="size-3.5" />
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(m.id)}
                    aria-label="Delete message"
                    className={cn(actionBtn, "hover:text-destructive")}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            );

            const quoteMine = m.replyTo?.memberId === selfId;

            return (
              <div key={m.id} id={`msg-${m.id}`} className="group/msg rounded-xl">
                {timeStamp}
                <div
                  className={cn(
                    "flex items-end gap-2",
                    mine ? "justify-end" : "justify-start",
                    sameAsPrev ? "mt-0.5" : "mt-2.5",
                    taps.length > 0 && !m.replyTo && "mt-4",
                  )}
                >
                  {!mine && (
                    <div className="w-7 shrink-0">
                      {!sameAsNext && <MemberAvatar name={m.name} color={m.color} size="sm" className="size-7" />}
                    </div>
                  )}
                  <div className={cn("relative flex max-w-[78%] min-w-0 flex-col", mine ? "items-end" : "items-start")}>
                    {!mine && !sameAsPrev && <span className="mb-0.5 ml-3 text-[11px] text-label-secondary">{m.name}</span>}

                    {/* Inline reply, Apple Messages style: the original as a small faded bubble, joined by a thread line. */}
                    {m.replyTo && (
                      <div className={cn("relative", taps.length > 0 ? "mb-4" : "mb-1", mine ? "pr-3" : "pl-3")}>
                        <span
                          aria-hidden
                          className={cn(
                            "absolute top-1/2 w-3 border-label-tertiary",
                            taps.length > 0 ? "h-[calc(50%+1.25rem)]" : "h-[calc(50%+0.5rem)]",
                            mine ? "right-0.5 rounded-tr-[12px] border-t-2 border-r-2" : "left-0.5 rounded-tl-[12px] border-t-2 border-l-2",
                          )}
                        />
                        <button
                          type="button"
                          onClick={() => jumpTo(m.replyTo!.id)}
                          className={cn(
                            "block max-w-full rounded-[16px] px-3 py-1.5 text-left text-[13px] leading-snug opacity-75 transition-opacity hover:opacity-100",
                            quoteMine ? "bg-primary/25 text-foreground" : "bg-bubble-other text-foreground",
                          )}
                        >
                          <span className="block text-[11px] font-semibold text-label-secondary">
                            {quoteMine ? "You" : m.replyTo.name}
                          </span>
                          <span className="line-clamp-2">{m.replyTo.text || "Message deleted"}</span>
                        </button>
                      </div>
                    )}

                    {m.deleted ? (
                      <p className="rounded-[18px] border border-dashed border-separator px-3 py-[6px] text-[13px] text-label-secondary italic">
                        Message deleted
                      </p>
                    ) : (
                      <div className="relative">
                        {/* Tapback picker */}
                        {pickerFor === m.id && (
                          <div
                            role="menu"
                            aria-label="Tapbacks"
                            className={cn(
                              "glass animate-bubble-in absolute bottom-full z-20 mb-2 flex gap-0.5 rounded-full bg-popover p-1 shadow-apple-lg ring-1 ring-black/5 dark:ring-white/10",
                              mine ? "right-0" : "left-0",
                            )}
                          >
                            {TAPBACKS.map((e) => (
                              <button
                                key={e}
                                type="button"
                                role="menuitemradio"
                                onClick={() => {
                                  onTapback(m.id, e);
                                  setPickerFor(null);
                                  setActiveId(null);
                                }}
                                aria-label={`Tapback ${e}`}
                                aria-checked={myTap === e}
                                className={cn(
                                  "grid size-9 place-items-center rounded-full text-[19px] transition-transform duration-200 ease-apple hover:scale-125 active:scale-90",
                                  myTap === e && "bg-primary",
                                )}
                              >
                                {e}
                              </button>
                            ))}
                          </div>
                        )}

                        <div
                          title={clockTime(m.ts)}
                          onClick={() => setActiveId((id) => (id === m.id ? null : m.id))}
                          onDoubleClick={() => onTapback(m.id, "❤️")}
                          className={cn(
                            "animate-bubble-in rounded-[18px] px-3 py-[7px] text-[15px] leading-[1.3] break-words whitespace-pre-wrap select-text",
                            mine ? "bg-primary text-primary-foreground" : "bg-bubble-other text-foreground",
                            mine && sameAsPrev && "rounded-tr-md",
                            mine && sameAsNext && "rounded-br-md",
                            !mine && sameAsPrev && "rounded-tl-md",
                            !mine && sameAsNext && "rounded-bl-md",
                          )}
                        >
                          {renderMentions(m.text, memberNames, selfName, mine)}
                        </div>

                        {/* Tapback badge, on the outer top corner like Messages */}
                        {taps.length > 0 && (
                          <button
                            type="button"
                            title={tapTitle}
                            onClick={() => setPickerFor((id) => (id === m.id ? null : m.id))}
                            className={cn(
                              "animate-bubble-in absolute -top-3.5 flex h-6 items-center gap-0.5 rounded-full px-1.5 text-[13px] shadow-md ring-2 ring-background",
                              mine ? "right-[calc(100%-14px)]" : "left-[calc(100%-14px)]",
                              myTap ? "bg-primary text-primary-foreground" : "bg-bubble-other text-foreground",
                            )}
                          >
                            {taps.slice(0, 3).map(([e]) => (
                              <span key={e} className="leading-none">
                                {e}
                              </span>
                            ))}
                            {tapTotal > 1 && <span className="ml-0.5 text-[11px] font-semibold tabular-nums">{tapTotal}</span>}
                          </button>
                        )}
                      </div>
                    )}

                    {replies && !m.deleted && (
                      <button
                        type="button"
                        onClick={() => jumpTo(replies.last)}
                        className={cn("mt-0.5 text-[11px] font-semibold text-primary hover:underline", mine ? "mr-2" : "ml-2")}
                      >
                        {replies.count === 1 ? "1 Reply" : `${replies.count} Replies`}
                      </button>
                    )}
                  </div>
                  {actions}
                </div>
              </div>
            );
          })}

          {typingIds.length > 0 && (
            <div className="mt-2.5 flex items-end gap-2" aria-label={`${typingNames.join(", ")} typing`}>
              <div className="w-7 shrink-0" />
              <div className="flex flex-col items-start">
                <span className="mb-0.5 ml-3 text-[11px] text-label-secondary">
                  {typingNames.length === 1 ? typingNames[0] : `${typingNames.length} people`}
                </span>
                <div className="animate-bubble-in flex gap-1 rounded-[18px] bg-bubble-other px-3.5 py-3">
                  <span className="size-2 animate-bounce rounded-full bg-label-secondary [animation-delay:-0.3s]" />
                  <span className="size-2 animate-bounce rounded-full bg-label-secondary [animation-delay:-0.15s]" />
                  <span className="size-2 animate-bounce rounded-full bg-label-secondary" />
                </div>
              </div>
            </div>
          )}
        </div>

        {!atBottom && (
          <button
            type="button"
            onClick={() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" })}
            className="glass absolute bottom-2 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-popover px-3 py-1.5 text-xs font-semibold text-primary shadow-apple ring-1 ring-black/5 dark:ring-white/10"
          >
            <ChevronDown className="size-3.5" /> New Messages
          </button>
        )}
      </div>

      <div className="space-y-2 px-3 pt-1 pb-3">
        {/* Tapback-style reaction bar */}
        <div className="flex items-center justify-between rounded-full bg-fill/70 px-1.5 py-1 dark:bg-fill">
          {REACTIONS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => onReact(e)}
              className="grid size-8 place-items-center rounded-full text-lg transition-transform duration-200 ease-apple hover:scale-125 active:scale-90"
              aria-label={`React ${e}`}
            >
              {e}
            </button>
          ))}
        </div>

        {replyTo && (
          <div className="animate-bubble-in flex items-center gap-2 rounded-2xl bg-fill/70 py-1.5 pr-1.5 pl-3 dark:bg-fill">
            <Reply className="size-3.5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-semibold text-primary">
                Replying to {replyTo.memberId === selfId ? "yourself" : replyTo.name}
              </p>
              <p className="truncate text-[12px] text-label-secondary">{replyTo.text}</p>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              className="grid size-6 place-items-center rounded-full bg-fill-strong text-label-secondary"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}
        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {tagOpen && (
            <div
              role="listbox"
              aria-label="Tag someone"
              className="glass absolute bottom-full left-0 z-10 mb-2 w-full overflow-hidden rounded-2xl bg-popover p-1.5 shadow-apple-lg ring-1 ring-black/5 dark:ring-white/10"
            >
              <p className="px-3 pt-1 pb-1.5 text-[11px] font-semibold text-label-secondary">Tag someone</p>
              {tagCandidates.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  role="option"
                  aria-selected={i === tagIdx}
                  onMouseEnter={() => setTagIdx(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickTag(m.name)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[14px]",
                    i === tagIdx && "bg-primary text-primary-foreground",
                  )}
                >
                  <MemberAvatar name={m.name} color={m.color} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                  {!m.online && <span className="text-[11px] opacity-60">away</span>}
                  {m.role !== "viewer" && (
                    <span className="text-[11px] opacity-70">{m.role === "host" ? "Host" : "Moderator"}</span>
                  )}
                </button>
              ))}
            </div>
          )}
          {showCommands && matching.length > 0 && (
            <div className="glass absolute bottom-full left-0 z-10 mb-2 w-full overflow-hidden rounded-2xl bg-popover p-1.5 shadow-apple-lg ring-1 ring-black/5 dark:ring-white/10">
              {matching.map((c) => (
                <button
                  key={c.cmd}
                  type="button"
                  className="flex w-full items-baseline gap-2 rounded-xl px-3 py-2 text-left text-[13px] hover:bg-primary hover:text-primary-foreground"
                  onClick={() => setText(c.args ? `${c.cmd} ` : c.cmd)}
                >
                  <span className="font-semibold">{c.cmd}</span>
                  <span className="opacity-60">{c.args}</span>
                  <span className="ml-auto opacity-70">{c.desc}</span>
                </button>
              ))}
            </div>
          )}
          <input
            ref={inputRef}
            value={text}
            disabled={chatMuted}
            onKeyDown={(e) => {
              if (tagOpen) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const d = e.key === "ArrowDown" ? 1 : -1;
                  setTagIdx((i) => (i + d + tagCandidates.length) % tagCandidates.length);
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  pickTag(tagCandidates[Math.min(tagIdx, tagCandidates.length - 1)].name);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setDismissedTag(tag?.start ?? null);
                  return;
                }
              }
              if (e.key === "Escape" && replyTo) setReplyTo(null);
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
            onChange={(e) => handleChange(e.target.value, e.target.selectionStart ?? e.target.value.length)}
            onBlur={() => {
              lastTypingSent.current = 0;
              onTyping(false);
            }}
            maxLength={LIMITS.chatMax}
            placeholder={chatMuted ? "A moderator muted you in chat" : replyTo ? "Reply" : "Message, or @ to tag someone"}
            aria-label="Chat message"
            suppressHydrationWarning
            className="h-9 w-full rounded-full border border-separator bg-card pr-10 pl-4 text-[15px] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-label-secondary focus:border-primary/50 focus:ring-4 focus:ring-ring/20 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label="Send"
            className="absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-primary text-primary-foreground transition-[transform,opacity] duration-200 ease-apple active:scale-90 disabled:scale-75 disabled:opacity-0"
          >
            <ArrowUp className="size-4" strokeWidth={2.75} />
          </button>
        </form>
      </div>
    </div>
  );
}
