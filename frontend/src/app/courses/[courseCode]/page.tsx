import { CatalogShell } from "@/components/layout/CatalogShell";
import { CourseDetailView } from "@/components/features/courses/CourseDetailView";

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ courseCode: string }>;
}) {
  const { courseCode } = await params;
  return (
    <CatalogShell title={`Course · ${courseCode}`}>
      <CourseDetailView courseCode={courseCode} />
    </CatalogShell>
  );
}
