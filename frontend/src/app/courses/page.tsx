import { Suspense } from "react";
import { CatalogShell } from "@/components/layout/CatalogShell";
import { CoursesCatalog } from "@/components/features/courses/CoursesCatalog";
import { Skeleton } from "@/components/ui/skeleton";

export default function CoursesPage() {
  return (
    <CatalogShell title="Course Catalog">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <CoursesCatalog />
      </Suspense>
    </CatalogShell>
  );
}
