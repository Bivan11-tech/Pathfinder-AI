import { ShieldCheck, ShieldAlert, CircleDashed } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { MasteryLevel } from "@/types/api";

export function MasteryLevelBadge({ level }: { level: MasteryLevel }) {
  switch (level) {
    case "mastered":
      return <Badge variant="primary">Mastered</Badge>;
    case "proficient":
      return (
        <Badge className="border-[var(--brand-primary-border)] bg-[var(--brand-secondary-soft)] text-[var(--brand-secondary)]">
          Proficient
        </Badge>
      );
    case "developing":
      return <Badge variant="warning">Developing</Badge>;
    case "novice":
      return <Badge variant="danger">Novice</Badge>;
    default:
      return <Badge variant="neutral">Unassessed</Badge>;
  }
}

export function EvidenceProvenanceBadge({
  hasVerified,
  evidenceCount,
  isCourseOnly = false,
}: {
  hasVerified: boolean;
  evidenceCount: number;
  isCourseOnly?: boolean;
}) {
  if (evidenceCount === 0) {
    return (
      <Badge variant="neutral">
        <CircleDashed className="h-3 w-3" aria-hidden="true" />
        {isCourseOnly ? "Course Only (Unassessed)" : "Unassessed"}
      </Badge>
    );
  }
  if (hasVerified) {
    return (
      <Badge variant="primary">
        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
        Verified
      </Badge>
    );
  }
  return (
    <Badge variant="warning">
      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
      Self-Declared
    </Badge>
  );
}
