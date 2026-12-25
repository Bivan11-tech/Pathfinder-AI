"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { getSkillLabel } from "@/lib/constants/skillMeta";
import type { PlanItemPayload } from "@/types/api";
import { PlanItemTypeBadge } from "@/components/features/plan/PlanBadges";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";

const STRIPE_COLORS: Record<string, string> = {
  institute_course: "border-l-[var(--text-secondary)]",
  open_resource: "border-l-[var(--brand-primary)]",
  exercise: "border-l-[var(--brand-ai)]",
  milestone: "border-l-[var(--status-warning)]",
};

export function PlanItemCard({
  item,
  tone = "default",
}: {
  item: PlanItemPayload;
  tone?: "default" | "added" | "removed";
}) {
  const [expanded, setExpanded] = React.useState(false);

  const deepLink =
    item.item_type === "institute_course"
      ? `/courses/${encodeURIComponent(item.code_or_id)}`
      : item.item_type === "open_resource"
        ? `/resources/${encodeURIComponent(item.code_or_id)}`
        : item.item_type === "exercise"
          ? `/practice`
          : null;

  const hasDetails = Boolean(
    item.rationale ||
      item.prerequisites?.length ||
      item.expected_outcome ||
      item.completion_criteria ||
      item.mastery_criteria,
  );

  return (
    <div
      className={cn(
        "rounded-[10px] border border-l-[3px] p-4 transition-colors",
        STRIPE_COLORS[item.item_type] ?? "border-l-[var(--border-strong)]",
        tone === "added"
          ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)]/50"
          : tone === "removed"
            ? "border-[var(--status-danger-border)] bg-[var(--status-danger-soft)]/50"
            : "border-[var(--border-default)] bg-[var(--bg-canvas)]",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {tone === "added" ? (
              <Badge variant="primary" className="font-mono text-[10px]">
                + Added
              </Badge>
            ) : tone === "removed" ? (
              <Badge variant="danger" className="font-mono text-[10px]">
                - Removed
              </Badge>
            ) : null}
            <PlanItemTypeBadge itemType={item.item_type} />
            <Badge variant="default" className="font-mono text-[11px]">
              {item.code_or_id}
            </Badge>
            {item.skill_addressed ? (
              <Badge variant="neutral" className="text-[11px]">
                {getSkillLabel(item.skill_addressed)}
              </Badge>
            ) : null}
          </div>

          <h4 className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</h4>
        </div>

        <div className="flex shrink-0 items-center gap-2 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
          {item.credits ? <span>{item.credits} cr</span> : null}
          {item.hours_per_week ? <span>{item.hours_per_week} hrs/wk</span> : null}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {hasDetails ? (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {expanded ? (
              <>
                Hide rationale & criteria
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                Show rationale & criteria
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        ) : (
          <span />
        )}

        {deepLink ? (
          <Link
            href={deepLink}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] hover:underline"
          >
            Open
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {expanded && hasDetails ? (
        <dl className="mt-3 space-y-2 border-t border-[var(--border-default)] pt-3 text-xs leading-relaxed">
          {item.rationale ? (
            <div>
              <dt className="font-medium text-[var(--text-primary)]">Rationale</dt>
              <dd className="text-[var(--text-secondary)]">{item.rationale}</dd>
            </div>
          ) : null}
          {item.prerequisites?.length ? (
            <div>
              <dt className="font-medium text-[var(--text-primary)]">Prerequisites</dt>
              <dd className="font-mono text-[var(--text-secondary)]">
                {item.prerequisites.join(", ")}
              </dd>
            </div>
          ) : null}
          {item.expected_outcome ? (
            <div>
              <dt className="font-medium text-[var(--text-primary)]">Expected outcome</dt>
              <dd className="text-[var(--text-secondary)]">{item.expected_outcome}</dd>
            </div>
          ) : null}
          {item.completion_criteria ? (
            <div>
              <dt className="font-medium text-[var(--text-primary)]">Completion criteria</dt>
              <dd className="text-[var(--text-secondary)]">{item.completion_criteria}</dd>
            </div>
          ) : null}
          {item.mastery_criteria ? (
            <div>
              <dt className="font-medium text-[var(--text-primary)]">Mastery criteria</dt>
              <dd className="text-[var(--text-secondary)]">{item.mastery_criteria}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}
