import { randomUUID } from "node:crypto";

export interface ErrorLogEntry {
  id: string;
  ts: number;
  /** "error" (default) or "warn"; older entries have no level. */
  level?: "warn" | "error";
  source: string;
  message: string;
  detail?: string;
}

const MAX_ERRORS = 300;

class ErrorLogStore {
  private entries: ErrorLogEntry[] = [];

  record(source: string, err: unknown, detail?: string, level: "warn" | "error" = "error") {
    const message =
      err instanceof Error ? err.message : typeof err === "string" ? err : JSON.stringify(err) || "Unknown error";
    const stack = err instanceof Error && err.stack ? err.stack.split("\n").slice(0, 6).join("\n") : undefined;
    const combinedDetail = [detail, stack].filter(Boolean).join("\n") || undefined;

    this.entries.unshift({
      id: randomUUID().slice(0, 8),
      ts: Date.now(),
      level,
      source,
      message: message.slice(0, 400),
      detail: combinedDetail?.slice(0, 1200),
    });

    if (this.entries.length > MAX_ERRORS) {
      this.entries.length = MAX_ERRORS;
    }
  }

  list(): ErrorLogEntry[] {
    return this.entries;
  }

  clear() {
    this.entries = [];
  }
}

export const errorLogs = new ErrorLogStore();
