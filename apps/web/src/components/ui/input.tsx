import * as React from "react"
import { cn } from "cn"

// Apple-style filled text field: soft gray fill, blue focus ring.
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      // Password managers and form-fill extensions add attributes (e.g. data-sharkid)
      // to inputs before React hydrates; don't treat those as hydration errors.
      suppressHydrationWarning
      className={cn(
        "h-10 w-full min-w-0 rounded-xl border border-transparent bg-fill px-3.5 text-[15px] text-foreground transition-[background-color,border-color,box-shadow] duration-200 ease-apple outline-none placeholder:text-label-secondary focus-visible:border-primary/60 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive/60 aria-invalid:ring-4 aria-invalid:ring-destructive/15",
        className
      )}
      {...props}
    />
  )
}

export { Input }
