"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

// Dynamic Island-style capsule notifications.
const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme = "system" } = useTheme()

  return (
    <Sonner
      theme={resolvedTheme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-system-green" />,
        info: <InfoIcon className="size-4 text-primary" />,
        warning: <TriangleAlertIcon className="size-4 text-system-orange" />,
        error: <OctagonXIcon className="size-4 text-system-red" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "glass mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-full bg-popover py-2.5 pr-5 pl-4 text-sm font-medium text-popover-foreground shadow-apple-lg ring-1 ring-black/5 dark:ring-white/10",
          title: "leading-snug",
          description: "text-label-secondary",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
