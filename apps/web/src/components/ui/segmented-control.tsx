"use client"

import * as React from "react"
import { cn } from "cn"

export interface SegmentItem<T extends string> {
  value: T
  label: React.ReactNode
  badge?: React.ReactNode
}

/** iOS-style segmented control with a sliding white thumb. */
export function SegmentedControl<T extends string>({
  items,
  value,
  onValueChange,
  className,
  "aria-label": ariaLabel,
}: {
  items: SegmentItem<T>[]
  value: T
  onValueChange: (v: T) => void
  className?: string
  "aria-label"?: string
}) {
  const index = Math.max(0, items.findIndex((i) => i.value === value))
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return
    e.preventDefault()
    const next = (index + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length
    onValueChange(items[next].value)
  }
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn("relative grid h-8 rounded-[9px] bg-fill p-[2px]", className)}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden
        className="absolute inset-y-[2px] left-[2px] rounded-[7px] bg-card shadow-[0_3px_8px_rgba(0,0,0,0.12),0_3px_1px_rgba(0,0,0,0.04)] ring-[0.5px] ring-black/5 transition-transform duration-300 ease-apple dark:bg-[#636366]"
        style={{
          width: `calc((100% - 4px) / ${items.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {items.map((item, i) => {
        const active = i === index
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onValueChange(item.value)}
            className={cn(
              "relative z-10 flex min-w-0 items-center justify-center gap-1.5 rounded-[7px] px-2 text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "font-semibold text-foreground" : "font-medium text-foreground/80 hover:text-foreground"
            )}
          >
            <span className="truncate">{item.label}</span>
            {item.badge}
          </button>
        )
      })}
    </div>
  )
}
