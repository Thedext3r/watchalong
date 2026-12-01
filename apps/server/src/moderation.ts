export interface BannedIp {
  ip: string;
  reason: string;
  bannedAt: number;
  expiresAt: number | null;
}

class ModerationStore {
  private bans = new Map<string, BannedIp>();
  maintenanceMode = false;

  private prune(now = Date.now()) {
    for (const [ip, entry] of this.bans) {
      if (entry.expiresAt !== null && now >= entry.expiresAt) {
        this.bans.delete(ip);
      }
    }
  }

  isBanned(rawIp: string): BannedIp | null {
    const ip = (rawIp || "").trim().replace(/^::ffff:/, "");
    if (!ip || ip === "unknown") return null;
    this.prune();
    return this.bans.get(ip) ?? null;
  }

  ban(rawIp: string, reason = "Abuse / spam", durationMinutes?: number | null): BannedIp {
    const ip = (rawIp || "").trim().replace(/^::ffff:/, "");
    const now = Date.now();
    const expiresAt =
      typeof durationMinutes === "number" && durationMinutes > 0 ? now + durationMinutes * 60_000 : null;
    const entry: BannedIp = {
      ip,
      reason: reason.trim().slice(0, 200) || "Abuse / spam",
      bannedAt: now,
      expiresAt,
    };
    this.bans.set(ip, entry);
    return entry;
  }

  unban(rawIp: string): boolean {
    const ip = (rawIp || "").trim().replace(/^::ffff:/, "");
    return this.bans.delete(ip);
  }

  snapshot() {
    this.prune();
    return {
      maintenanceMode: this.maintenanceMode,
      bannedIps: [...this.bans.values()].sort((a, b) => b.bannedAt - a.bannedAt),
    };
  }
}

export const moderation = new ModerationStore();
