import type { Member } from "@watchalong/shared";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Monogram avatar with a soft gradient, like Contacts. */
export function MemberAvatar({
  name,
  color,
  online,
  size = "default",
  className,
}: Pick<Member, "name" | "color"> & { online?: boolean; size?: "sm" | "default" | "lg"; className?: string }) {
  return (
    <span
      title={name}
      className={cn(
        "relative inline-grid shrink-0 place-items-center rounded-full font-semibold text-white select-none",
        size === "sm" && "size-6 text-[10px]",
        size === "default" && "size-8 text-xs",
        size === "lg" && "size-10 text-sm",
        className,
      )}
      style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${color || "#8e8e93"} 80%, white), ${color || "#8e8e93"})` }}
    >
      {initials(name)}
      {online !== undefined && (
        <span
          className={cn(
            "absolute -right-px -bottom-px size-2.5 rounded-full ring-2 ring-card",
            online ? "bg-system-green" : "bg-label-tertiary",
          )}
        />
      )}
    </span>
  );
}
