"use client";

import { Globe, MapPin } from "lucide-react";
import { useState } from "react";
import type { AdminTrafficLocation } from "@/lib/api";
import { cn } from "@/lib/utils";
import { WORLD_LAND_PATHS } from "./world-land-paths";

/** Project (lat, lon) onto the 1000x500 equirectangular SVG canvas (lat 85..-60). */
function project(lat: number, lon: number): { x: number; y: number } {
  const x = ((lon + 180) / 360) * 1000;
  const y = ((85 - lat) / 145) * 500;
  return {
    x: Math.max(8, Math.min(992, x)),
    y: Math.max(8, Math.min(492, y)),
  };
}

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
  const totalVisits = countryRows.reduce((n, c) => n + c.visits, 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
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
            <g className="fill-foreground/20 stroke-foreground/10" strokeWidth="0.6" strokeLinejoin="round">
              {WORLD_LAND_PATHS.map((d, i) => (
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
      {/* Beside the map (wide screens) the card matches the map's height and the list fills
          it; h-0 + min-h-full stops a long list from stretching the row. */}
      <div className="flex flex-col rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-apple)] lg:h-0 lg:min-h-full">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          <div className="flex items-center gap-2">
            <MapPin className="size-4 text-primary" />
            <h2 className="text-sm font-semibold tracking-tight">Regions & Cities</h2>
          </div>
          <span className="text-xs text-label-secondary">
            {countryRows.length} {countryRows.length === 1 ? "country" : "countries"} · {locations.length}{" "}
            {locations.length === 1 ? "city" : "cities"}
          </span>
        </div>

        {/* Countries: share of visits, so the card says something even with few cities. */}
        {countryRows.length > 0 && (
          <div className="mb-3 grid grid-cols-1 gap-2 border-b border-separator/60 pb-3">
            {countryRows.slice(0, 5).map((c) => {
              const share = totalVisits ? Math.round((c.visits / totalVisits) * 100) : 0;
              return (
                <div key={c.country} className="text-xs">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-medium">{c.country}</span>
                    <span className="shrink-0 text-label-secondary tabular-nums">
                      {c.active > 0 && <span className="mr-1.5 text-system-green">{c.active} live</span>}
                      {share}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-fill">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(share, 2)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="mb-2 text-[11px] font-semibold tracking-wider text-label-secondary uppercase">Cities</p>

        {locations.length === 0 ? (
          <p className="py-8 text-center text-xs text-label-secondary">No traffic data yet.</p>
        ) : (
          <div className="scrollbar-thin -mx-1 flex max-h-[320px] min-h-0 flex-col gap-2 overflow-y-auto px-1 pb-1 lg:max-h-none lg:flex-1">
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
