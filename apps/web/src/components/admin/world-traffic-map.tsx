"use client";

import { Globe, MapPin } from "lucide-react";
import { useState } from "react";
import type { AdminTrafficLocation } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Project (lat, lon) onto a 1000x500 equirectangular SVG canvas. */
function project(lat: number, lon: number): { x: number; y: number } {
  const x = ((lon + 180) / 360) * 1000;
  const y = ((90 - lat) / 180) * 500;
  return {
    x: Math.max(8, Math.min(992, x)),
    y: Math.max(8, Math.min(492, y)),
  };
}

/**
 * Simplified continent outlines in equirectangular (1000x500) coordinates so the
 * map renders instantly with zero external tile/API dependencies.
 */
const LAND_PATHS = [
  // North America + Central America
  "M 55 95 L 95 72 L 155 62 L 220 58 L 285 62 L 315 88 L 300 120 L 265 142 L 245 170 L 222 182 L 202 204 L 214 224 L 236 236 L 224 246 L 202 232 L 182 206 L 155 182 L 136 150 L 105 130 L 68 118 Z",
  // Greenland
  "M 328 40 L 385 32 L 415 48 L 392 86 L 352 96 L 325 76 Z",
  // South America
  "M 238 248 L 278 250 L 318 272 L 348 302 L 335 344 L 306 382 L 282 426 L 264 452 L 252 444 L 256 392 L 244 342 L 228 292 Z",
  // UK & Ireland
  "M 468 100 L 482 96 L 486 116 L 470 120 Z",
  // Europe
  "M 468 136 L 490 112 L 520 92 L 560 80 L 605 84 L 615 112 L 598 142 L 575 154 L 548 166 L 520 162 L 492 168 L 468 158 Z",
  // Africa
  "M 465 178 L 512 172 L 558 182 L 594 214 L 612 246 L 594 294 L 574 344 L 544 378 L 518 370 L 505 318 L 492 276 L 458 252 L 452 212 Z",
  // Madagascar
  "M 604 316 L 618 312 L 614 346 L 600 344 Z",
  // Asia
  "M 602 82 L 668 62 L 758 60 L 848 72 L 905 90 L 892 124 L 856 144 L 832 176 L 802 206 L 766 226 L 732 238 L 704 260 L 686 232 L 656 224 L 626 206 L 598 184 L 588 152 Z",
  // Japan
  "M 868 134 L 882 126 L 886 154 L 870 164 Z",
  // SE Asia / Indonesia islands
  "M 760 256 L 792 258 L 804 274 L 774 278 Z M 815 268 L 846 270 L 850 282 L 818 282 Z",
  // Australia
  "M 786 312 L 838 298 L 882 316 L 894 354 L 866 382 L 816 380 L 784 358 Z",
  // New Zealand
  "M 926 376 L 942 368 L 944 396 L 926 402 Z",
];

export function WorldTrafficMap({ locations }: { locations: AdminTrafficLocation[] }) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const mappable = locations.filter((l) => !l.isLocal && (l.lat !== 0 || l.lon !== 0));
  const localEntry = locations.find((l) => l.isLocal);
  const selected = mappable.find((l) => l.key === selectedKey) ?? null;

  const countries = new Map<string, { country: string; countryCode: string; active: number; visits: number }>();
  for (const loc of locations) {
    const k = loc.country || "Unknown";
    const cur = countries.get(k);
    if (cur) {
      cur.active += loc.activeCount;
      cur.visits += loc.visitCount;
    } else {
      countries.set(k, {
        country: k,
        countryCode: loc.countryCode,
        active: loc.activeCount,
        visits: loc.visitCount,
      });
    }
  }
  const countryRows = [...countries.values()].sort((a, b) => b.active - a.active || b.visits - a.visits);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)] lg:col-span-2">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="size-4 text-primary" />
            <h2 className="text-sm font-semibold tracking-tight">Live Traffic Map</h2>
          </div>
          <div className="flex items-center gap-3 text-xs text-label-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-system-green" />
              Active now
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-primary/70" />
              Recent (24h)
            </span>
            {localEntry && (
              <span className="rounded-full bg-fill px-2 py-0.5 text-[11px] font-medium text-foreground">
                Localhost: {localEntry.activeCount} live · {localEntry.visitCount} hits
              </span>
            )}
          </div>
        </div>

        <div className="relative aspect-[2/1] w-full overflow-hidden rounded-xl border border-border/70 bg-background/60">
          <svg
            viewBox="0 0 1000 500"
            className="h-full w-full select-none"
            role="img"
            aria-label="World map of active and recent website traffic"
          >
            {/* Subtle lat/lon grid */}
            <g stroke="currentColor" strokeOpacity="0.06" strokeWidth="1">
              {[100, 200, 250, 300, 400].map((y) => (
                <line key={`h-${y}`} x1="0" y1={y} x2="1000" y2={y} />
              ))}
              {[125, 250, 375, 500, 625, 750, 875].map((x) => (
                <line key={`v-${x}`} x1={x} y1="0" x2={x} y2="500" />
              ))}
            </g>

            {/* Continents */}
            <g className="fill-foreground/10 stroke-foreground/15" strokeWidth="1.2" strokeLinejoin="round">
              {LAND_PATHS.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>

            {/* Traffic Pins */}
            {mappable.map((loc) => {
              const { x, y } = project(loc.lat, loc.lon);
              const isActive = loc.activeCount > 0;
              const radius = isActive ? Math.min(10, 4.5 + loc.activeCount * 1.2) : 4;
              const isSelected = selectedKey === loc.key;
              return (
                <g
                  key={loc.key}
                  transform={`translate(${x}, ${y})`}
                  className="cursor-pointer"
                  onMouseEnter={() => setSelectedKey(loc.key)}
                  onClick={() => setSelectedKey(isSelected ? null : loc.key)}
                >
                  {isActive && (
                    <circle
                      r={radius + 6}
                      className="animate-ping fill-system-green/35"
                      style={{ animationDuration: "2.2s" }}
                    />
                  )}
                  <circle
                    r={radius}
                    className={cn(
                      "transition-transform duration-150",
                      isActive ? "fill-system-green stroke-card" : "fill-primary/75 stroke-card",
                      isSelected && "scale-125",
                    )}
                    strokeWidth="1.5"
                  />
                </g>
              );
            })}
          </svg>

          {mappable.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="rounded-full border border-border bg-card/90 px-3 py-1.5 text-xs text-label-secondary backdrop-blur">
                {localEntry
                  ? "Only localhost traffic recorded so far — public visitor IPs will appear on the map."
                  : "No visitor traffic recorded yet."}
              </div>
            </div>
          )}

          {selected && (
            <div className="absolute bottom-3 left-3 rounded-xl border border-border bg-card/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
              <div className="font-semibold text-foreground">
                {selected.city}, {selected.country} ({selected.countryCode})
              </div>
              <div className="mt-0.5 text-label-secondary">
                {selected.activeCount} active · {selected.visitCount} visits
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Country / City Breakdown */}
      <div className="flex flex-col rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)]">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="size-4 text-primary" />
            <h2 className="text-sm font-semibold tracking-tight">Regions & Cities</h2>
          </div>
          <span className="text-xs text-label-secondary">{countryRows.length} total</span>
        </div>

        {locations.length === 0 ? (
          <p className="py-8 text-center text-xs text-label-secondary">No traffic data yet.</p>
        ) : (
          <div className="scrollbar-thin flex max-h-[260px] flex-col gap-2 overflow-y-auto pr-1">
            {locations.map((loc) => (
              <button
                key={loc.key}
                type="button"
                onClick={() => !loc.isLocal && setSelectedKey(loc.key === selectedKey ? null : loc.key)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border border-transparent bg-fill/60 px-3 py-2 text-left text-xs transition-colors hover:bg-fill",
                  selectedKey === loc.key && "border-primary/40 bg-fill",
                )}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground">
                    {loc.city}
                    {loc.country && loc.country !== loc.city ? `, ${loc.country}` : ""}
                  </div>
                  <div className="text-[11px] text-label-secondary">{loc.countryCode}</div>
                </div>
                <div className="shrink-0 text-right">
                  {loc.activeCount > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-system-green/15 px-2 py-0.5 text-[11px] font-medium text-system-green">
                      <span className="size-1.5 rounded-full bg-system-green" />
                      {loc.activeCount} live
                    </span>
                  ) : (
                    <span className="text-[11px] text-label-secondary">idle</span>
                  )}
                  <div className="mt-0.5 text-[11px] text-label-secondary">{loc.visitCount} hits</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
