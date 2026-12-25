import { Suspense } from "react";
import { RoadmapHub } from "@/components/features/plan/RoadmapHub";
import { Skeleton } from "@/components/ui/skeleton";

export default function PlanPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <RoadmapHub />
    </Suspense>
  );
}
