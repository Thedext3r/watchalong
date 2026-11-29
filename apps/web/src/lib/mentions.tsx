import type { ReactNode } from "react";

/** @-tags in chat. Names may contain spaces, so we match against the actual member names. */

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Longest names first, so "@Sam Lee" wins over "@Sam". */
function namePattern(names: string[]): string | null {
  const unique = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  return unique.length ? unique.map(escape).join("|") : null;
}

/** True if `text` tags `name` (case-insensitive, whole name only). */
export function tags(text: string, name: string): boolean {
  if (!name) return false;
  return new RegExp(`(^|\\s)@${escape(name)}(?![\\p{L}\\p{N}_])`, "iu").test(text);
}

/**
 * Split a message into plain text and highlighted @-tags. Tags of the current
 * user stand out; others are just bold and colored.
 */
export function renderMentions(text: string, names: string[], selfName: string, onBlue: boolean): ReactNode[] {
  const pattern = namePattern(names);
  if (!pattern || !text.includes("@")) return [text];
  const re = new RegExp(`(^|\\s)@(${pattern})(?![\\p{L}\\p{N}_])`, "giu");
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const start = m.index + m[1].length;
    if (start > last) out.push(text.slice(last, start));
    const name = m[2];
    const isSelf = name.toLowerCase() === selfName.toLowerCase();
    out.push(
      <span
        key={start}
        className={
          isSelf
            ? "rounded-md bg-system-orange/20 px-1 font-semibold text-system-orange"
            : onBlue
              ? "font-semibold underline decoration-white/50 underline-offset-2"
              : "font-semibold text-primary"
        }
      >
        @{name}
      </span>,
    );
    last = start + 1 + name.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * The tag being typed at the caret, if any: an "@" at the start of the text or
 * after a space, followed by up to `max` characters with no line break.
 */
export function activeTag(text: string, caret: number, max = 24): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.length > max || /\n/.test(query) || /\s{2,}/.test(query)) return null;
  return { start: at, query };
}
