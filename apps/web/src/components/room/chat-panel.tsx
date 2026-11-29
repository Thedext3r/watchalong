"use client";

import { LIMITS, REACTIONS, TAPBACKS, type ChatMessage, type Member } from "@watchalong/shared";
import { ChevronDown, CornerDownRight, Crown, MessageSquareText, Mic, Reply, Shield, Smile, SmilePlus, Trash2, X } from "lucide-react";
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

/** Emoji offered by the picker inside the chat box. */
const EMOJI = [
  "😂", "🤣", "😭", "💀", "🔥", "❤️", "😍", "🥰", "😎", "🤔", "😮", "😱", "😡", "🥶", "🤯", "😴",
  "👍", "👎", "👏", "🙌", "🫡", "🤝", "🙏", "💪", "💯", "👀", "🎉", "✨", "⚡", "🏆", "🎮", "⚽",
  "🍿", "🎬", "🎤", "🎧", "📢", "🚀", "🐐", "🤡", "😈", "👑", "🥲", "😅", "🙃", "😏", "🤫", "🫠",
];

/** "5:21" style time for the compact chat rows. */
const shortTime = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "");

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
  /** Message whose reaction picker is open. */
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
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

  /** Insert text at the caret (emoji picker, clicking a username). */
  const insertAtCaret = (insert: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = (text.slice(0, start) + insert + text.slice(end)).slice(0, LIMITS.chatMax);
    const pos = Math.min(next.length, start + insert.length);
    setText(next);
    setCaret(pos);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(pos, pos);
    });
  };

  const memberById = new Map(members.map((m) => [m.id, m]));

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

  const roleBadges = (memberId: string | null) => {
    const m = memberId ? memberById.get(memberId) : undefined;
    if (!m) return null;
    const list: { key: string; title: string; bg: string; icon: React.ReactNode }[] = [];
    if (m.role === "host") list.push({ key: "host", title: "Host", bg: "#ff9f0a", icon: <Crown /> });
    if (m.role === "mod") list.push({ key: "mod", title: "Moderator", bg: "#30d158", icon: <Shield /> });
    if (m.chatMod) list.push({ key: "chatmod", title: "Chat Moderator", bg: "#bf5af2", icon: <MessageSquareText /> });
    if (m.speaker) list.push({ key: "speaker", title: "Speaker", bg: "#0a84ff", icon: <Mic /> });
    if (!list.length) return null;
    return (
      <span className="mr-1 inline-flex translate-y-[2px] gap-0.5">
        {list.map((b) => (
          <span
            key={b.key}
            title={b.title}
            className="inline-grid size-4 place-items-center rounded-[4px] text-white [&_svg]:size-2.5"
            style={{ background: b.bg }}
          >
            {b.icon}
          </span>
        ))}
      </span>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          ref={listRef}
          onScroll={onScroll}
          className="scrollbar-thin absolute inset-0 overflow-y-auto overscroll-contain px-1.5 pt-2 pb-1"
          role="log"
          aria-live="polite"
        >
          {all.length === 0 && (
            <div className="grid h-full place-items-center px-6 text-center">
              <div>
                <p className="text-[15px] font-semibold">Welcome to the chat!</p>
                <p className="mt-1 text-[13px] text-label-secondary">Say hi, @ to tag someone, or / for commands.</p>
              </div>
            </div>
          )}

          {all.map((m) => {
            if (m.kind === "system") {
              return (
                <p key={m.id} className="px-2 py-1 text-[12px] leading-snug whitespace-pre-line text-label-secondary italic">
                  {m.text}
                </p>
              );
            }

            const mine = m.memberId === selfId;
            const highlight = !mine && !m.deleted && (tags(m.text, selfName) || m.replyTo?.memberId === selfId);
            const canDelete = !m.deleted && (mine || canModerate);
            const taps = Object.entries(m.reactions ?? {})
              .filter(([, ids]) => ids.length > 0)
              .sort((a, b) => b[1].length - a[1].length);
            const myTap = taps.find(([, ids]) => ids.includes(selfId))?.[0];
            const replies = replyIndex.get(m.id);
            const actionBtn =
              "grid size-7 place-items-center rounded-md text-label-secondary transition-colors hover:bg-accent hover:text-foreground";

            return (
              <div
                key={m.id}
                id={`msg-${m.id}`}
                onClick={() => setActiveId((id) => (id === m.id ? null : m.id))}
                className={cn(
                  "group/msg relative rounded-md px-2 py-[3px] transition-colors hover:bg-accent",
                  highlight && "border-l-2 border-system-orange bg-system-orange/10 pl-[6px] hover:bg-system-orange/15",
                  activeId === m.id && "bg-accent",
                )}
              >
                {m.replyTo && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      jumpTo(m.replyTo!.id);
                    }}
                    className="flex w-full min-w-0 items-center gap-1 pb-0.5 text-left text-[12px] text-label-secondary hover:text-foreground"
                  >
                    <CornerDownRight className="size-3 shrink-0" />
                    <span className="shrink-0">Replying to</span>
                    <span className="shrink-0 font-semibold">@{m.replyTo.memberId === selfId ? selfName : m.replyTo.name}:</span>
                    <span className="truncate">{m.replyTo.text || "message deleted"}</span>
                  </button>
                )}

                <p className="text-[14px] leading-[1.45] break-words">
                  <span className="mr-1.5 text-[11px] text-label-tertiary tabular-nums" title={clockTime(m.ts)}>
                    {shortTime(m.ts)}
                  </span>
                  {roleBadges(m.memberId)}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!mine) insertAtCaret(`@${m.name} `);
                    }}
                    title={mine ? "You" : `Tag ${m.name}`}
                    className="font-bold hover:underline"
                    style={{ color: m.color }}
                  >
                    {m.name}
                  </button>
                  {m.kind === "me" ? (
                    <span className="ml-1 italic" style={{ color: m.color }}>
                      {m.text}
                    </span>
                  ) : (
                    <>
                      <span className="text-label-secondary">: </span>
                      {m.deleted ? (
                        <span className="text-label-tertiary italic">&lt;message deleted&gt;</span>
                      ) : (
                        <span>{renderMentions(m.text, memberNames, selfName, false)}</span>
                      )}
                    </>
                  )}
                </p>

                {(taps.length > 0 || replies) && !m.deleted && (
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    {taps.map(([e, ids]) => (
                      <button
                        key={e}
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onTapback(m.id, e);
                        }}
                        title={ids.map((id) => (id === selfId ? "You" : (nameOf.get(id) ?? "Someone"))).join(", ")}
                        className={cn(
                          "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[12px] font-semibold tabular-nums transition-colors",
                          myTap === e ? "border-primary/60 bg-primary/15 text-primary" : "border-separator bg-fill/50 hover:bg-fill",
                        )}
                      >
                        <span className="text-[13px]">{e}</span>
                        {ids.length}
                      </button>
                    ))}
                    {replies && (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          jumpTo(replies.last);
                        }}
                        className="ml-0.5 text-[12px] font-semibold text-primary hover:underline"
                      >
                        {replies.count === 1 ? "1 reply" : `${replies.count} replies`}
                      </button>
                    )}
                  </div>
                )}

                {/* Hover actions, top-right like stream chats */}
                {!m.deleted && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      "absolute -top-3 right-1 z-10 hidden items-center gap-0.5 rounded-lg bg-card p-0.5 shadow-apple ring-1 ring-black/5 group-hover/msg:flex dark:ring-white/10",
                      (activeId === m.id || pickerFor === m.id) && "flex",
                    )}
                  >
                    <button type="button" onClick={() => startReply(m)} aria-label={`Reply to ${m.name}`} className={actionBtn}>
                      <Reply className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerFor((id) => (id === m.id ? null : m.id))}
                      aria-label="React to message"
                      aria-expanded={pickerFor === m.id}
                      className={actionBtn}
                    >
                      <SmilePlus className="size-3.5" />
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
                    {pickerFor === m.id && (
                      <div
                        role="menu"
                        aria-label="Reactions"
                        className="absolute top-full right-0 z-20 mt-1 flex gap-0.5 rounded-lg bg-popover p-1 shadow-apple-lg ring-1 ring-black/5 dark:ring-white/10"
                      >
                        {TAPBACKS.map((e) => (
                          <button
                            key={e}
                            type="button"
                            role="menuitemradio"
                            aria-checked={myTap === e}
                            aria-label={`React with ${e}`}
                            onClick={() => {
                              onTapback(m.id, e);
                              setPickerFor(null);
                              setActiveId(null);
                            }}
                            className={cn(
                              "grid size-8 place-items-center rounded-md text-[17px] transition-transform hover:scale-110 hover:bg-accent",
                              myTap === e && "bg-primary/20",
                            )}
                          >
                            {e}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!atBottom && (
          <button
            type="button"
            onClick={() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" })}
            className="absolute bottom-2 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-apple"
          >
            <ChevronDown className="size-3.5" /> More messages below
          </button>
        )}
      </div>

      <div className="space-y-2 border-t border-separator/60 px-2 pt-2 pb-2.5">
        <p className="h-4 px-1 text-[12px] text-label-secondary" aria-live="polite">
          {typingNames.length === 1
            ? `${typingNames[0]} is typing…`
            : typingNames.length === 2
              ? `${typingNames[0]} and ${typingNames[1]} are typing…`
              : typingNames.length > 2
                ? "Several people are typing…"
                : ""}
        </p>

        {replyTo && (
          <div className="flex items-center gap-2 rounded-lg bg-fill/70 py-1.5 pr-1.5 pl-2.5 dark:bg-fill">
            <CornerDownRight className="size-3.5 shrink-0 text-primary" />
            <p className="min-w-0 flex-1 truncate text-[12px]">
              <span className="text-label-secondary">Replying to </span>
              <span className="font-semibold">@{replyTo.memberId === selfId ? selfName : replyTo.name}</span>
              <span className="text-label-secondary">: {replyTo.text}</span>
            </p>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              className="grid size-6 place-items-center rounded-md text-label-secondary hover:bg-fill-strong"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            setEmojiOpen(false);
            submit();
          }}
        >
          {tagOpen && (
            <div
              role="listbox"
              aria-label="Tag someone"
              className="absolute bottom-full left-0 z-10 mb-2 w-full overflow-hidden rounded-lg bg-popover p-1 shadow-apple-lg ring-1 ring-black/5 dark:ring-white/10"
            >
              <p className="px-2.5 pt-1 pb-1 text-[11px] font-semibold text-label-secondary">Tag someone</p>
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
                    "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[14px]",
                    i === tagIdx && "bg-primary text-primary-foreground",
                  )}
                >
                  <MemberAvatar name={m.name} color={m.color} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-semibold">{m.name}</span>
                  {!m.online && <span className="text-[11px] opacity-60">away</span>}
                  {m.role !== "viewer" && <span className="text-[11px] opacity-70">{m.role === "host" ? "Host" : "Moderator"}</span>}
                </button>
              ))}
            </div>
          )}
          {showCommands && matching.length > 0 && (
            <div className="absolute bottom-full left-0 z-10 mb-2 w-full overflow-hidden rounded-lg bg-popover p-1 shadow-apple-lg ring-1 ring-black/5 dark:ring-white/10">
              {matching.map((c) => (
                <button
                  key={c.cmd}
                  type="button"
                  className="flex w-full items-baseline gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-primary hover:text-primary-foreground"
                  onClick={() => setText(c.args ? `${c.cmd} ` : c.cmd)}
                >
                  <span className="font-semibold">{c.cmd}</span>
                  <span className="opacity-60">{c.args}</span>
                  <span className="ml-auto opacity-70">{c.desc}</span>
                </button>
              ))}
            </div>
          )}
          {emojiOpen && (
            <div className="absolute right-0 bottom-full z-10 mb-2 w-full rounded-lg bg-popover p-2 shadow-apple-lg ring-1 ring-black/5 dark:ring-white/10">
              <p className="px-1 pb-1.5 text-[11px] font-semibold text-label-secondary">Emoji</p>
              <div className="grid grid-cols-8 gap-0.5">
                {EMOJI.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onMouseDown={(ev) => ev.preventDefault()}
                    onClick={() => insertAtCaret(e)}
                    className="grid aspect-square place-items-center rounded-md text-xl transition-transform hover:scale-110 hover:bg-accent"
                    aria-label={`Insert ${e}`}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="relative">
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
                if (e.key === "Escape") {
                  if (emojiOpen) setEmojiOpen(false);
                  else if (replyTo) setReplyTo(null);
                }
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
              onChange={(e) => handleChange(e.target.value, e.target.selectionStart ?? e.target.value.length)}
              onBlur={() => {
                lastTypingSent.current = 0;
                onTyping(false);
              }}
              maxLength={LIMITS.chatMax}
              placeholder={chatMuted ? "A moderator muted you in chat" : replyTo ? "Send a reply" : "Send a message"}
              aria-label="Chat message"
              suppressHydrationWarning
              className="h-10 w-full rounded-lg border border-transparent bg-fill pr-10 pl-3 text-[14px] outline-none transition-[border-color,background-color] duration-200 placeholder:text-label-secondary focus:border-primary/60 focus:bg-card disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setEmojiOpen((o) => !o)}
              aria-label="Emoji"
              aria-expanded={emojiOpen}
              disabled={chatMuted}
              className={cn(
                "absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-label-secondary hover:bg-fill-strong hover:text-foreground",
                emojiOpen && "bg-fill-strong text-foreground",
              )}
            >
              <Smile className="size-[18px]" />
            </button>
          </div>

          <div className="mt-2 flex items-center gap-1">
            {/* Quick reactions that float over the video */}
            <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden" aria-label="React on the video">
              {REACTIONS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => onReact(e)}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-[16px] transition-transform duration-150 hover:scale-125 hover:bg-accent active:scale-90"
                  aria-label={`React ${e}`}
                  title="Send a reaction to the video"
                >
                  {e}
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={!text.trim() || chatMuted}
              className="h-8 shrink-0 rounded-md bg-system-green px-4 text-[13px] font-bold text-black transition-[opacity,transform] active:scale-95 disabled:opacity-40"
            >
              Chat
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
