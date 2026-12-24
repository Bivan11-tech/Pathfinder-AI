import { Suspense } from "react";
import { PracticeHub } from "@/components/features/practice/PracticeHub";
import { Skeleton } from "@/components/ui/skeleton";

export default function PracticePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <PracticeHub />
    </Suspense>
  );
}
