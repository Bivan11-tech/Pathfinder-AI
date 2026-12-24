import { Compass } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export function Logo({
  collapsed = false,
  className,
}: {
  collapsed?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
        aria-hidden="true"
      >
        <Compass className="h-4.5 w-4.5" strokeWidth={2} />
      </span>
      {!collapsed ? (
        <span className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Pathfinder<span className="text-[var(--brand-primary)]">AI</span>
        </span>
      ) : null}
    </span>
  );
}
