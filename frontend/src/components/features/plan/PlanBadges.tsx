import { BookOpen, ClipboardCheck, Flag, GraduationCap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { PlanStatus } from "@/types/api";

export function PlanStatusBadge({ status }: { status: PlanStatus }) {
  switch (status) {
    case "active":
      return <Badge variant="primary">Active</Badge>;
    case "proposed":
      return <Badge variant="warning">Proposed</Badge>;
    case "rejected":
      return <Badge variant="danger">Rejected</Badge>;
    case "superseded":
      return <Badge variant="neutral">Superseded</Badge>;
    default:
      return <Badge variant="default">{status}</Badge>;
  }
}

export function PlanItemTypeBadge({ itemType }: { itemType: string }) {
  switch (itemType) {
    case "institute_course":
      return (
        <Badge variant="default">
          <GraduationCap className="h-3 w-3" aria-hidden="true" />
          Course
        </Badge>
      );
    case "open_resource":
      return (
        <Badge variant="primary">
          <BookOpen className="h-3 w-3" aria-hidden="true" />
          Resource
        </Badge>
      );
    case "exercise":
      return (
        <Badge variant="ai">
          <ClipboardCheck className="h-3 w-3" aria-hidden="true" />
          Exercise
        </Badge>
      );
    case "milestone":
      return (
        <Badge variant="warning">
          <Flag className="h-3 w-3" aria-hidden="true" />
          Milestone
        </Badge>
      );
    default:
      return <Badge variant="default">{itemType}</Badge>;
  }
}
