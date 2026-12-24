import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-tight whitespace-nowrap",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-default)]",
        primary:
          "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] border-[var(--brand-primary-border)]",
        warning:
          "bg-[var(--status-warning-soft)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
        danger:
          "bg-[var(--status-danger-soft)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
        ai: "bg-[var(--brand-ai-soft)] text-[var(--brand-ai)] border-[var(--brand-ai-border)]",
        neutral:
          "bg-[var(--status-neutral-soft)] text-[var(--text-secondary)] border-[var(--status-neutral-border)] border-dashed",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
