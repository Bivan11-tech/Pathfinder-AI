import { Suspense } from "react";
import { CatalogShell } from "@/components/layout/CatalogShell";
import { ResourcesHub } from "@/components/features/resources/ResourcesHub";
import { Skeleton } from "@/components/ui/skeleton";

export default function ResourcesPage() {
  return (
    <CatalogShell title="Learning Resources">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <ResourcesHub />
      </Suspense>
    </CatalogShell>
  );
}
