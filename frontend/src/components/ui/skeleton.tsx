import { cn } from "@/lib/utils/cn";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-[8px] bg-[var(--bg-surface-muted)]",
        className,
      )}
      aria-hidden="true"
    />
  );
}
