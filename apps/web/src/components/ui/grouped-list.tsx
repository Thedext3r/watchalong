import * as React from "react"
import { cn } from "cn"

/** iOS Settings-style inset grouped section. */
export function GroupedSection({
  header,
  footer,
  children,
  className,
}: {
  header?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("grid gap-1.5", className)}>
      {header && <h3 className="px-4 text-[13px] text-label-secondary uppercase">{header}</h3>}
      <div className="overflow-hidden rounded-xl bg-fill/60 dark:bg-fill [&>*+*]:border-t [&>*+*]:border-separator/70">
        {children}
      </div>
      {footer && <p className="px-4 text-[13px] leading-snug text-label-secondary">{footer}</p>}
    </section>
  )
}

export function GroupedRow({
  icon,
  iconBg,
  title,
  subtitle,
  trailing,
  className,
  htmlFor,
}: {
  icon?: React.ReactNode
  iconBg?: string
  title: React.ReactNode
  subtitle?: React.ReactNode
  trailing?: React.ReactNode
  className?: string
  htmlFor?: string
}) {
  const Title = htmlFor ? "label" : "div"
  return (
    <div className={cn("flex min-h-11 items-center gap-3 px-4 py-2", className)}>
      {icon && (
        <span
          className="grid size-7 shrink-0 place-items-center rounded-[7px] text-white [&_svg]:size-4"
          style={{ backgroundColor: iconBg }}
        >
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <Title htmlFor={htmlFor} className="block text-[15px] leading-tight">
          {title}
        </Title>
        {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-label-secondary">{subtitle}</p>}
      </div>
      {trailing}
    </div>
  )
}
