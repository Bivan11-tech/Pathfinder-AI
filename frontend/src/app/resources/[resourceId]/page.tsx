import { CatalogShell } from "@/components/layout/CatalogShell";
import { ResourceDetailView } from "@/components/features/resources/ResourceDetailView";

export default async function ResourceDetailPage({
  params,
}: {
  params: Promise<{ resourceId: string }>;
}) {
  const { resourceId } = await params;
  return (
    <CatalogShell title={`Resource · ${resourceId}`}>
      <ResourceDetailView resourceId={resourceId} />
    </CatalogShell>
  );
}
