import { PracticeRunner } from "@/components/features/practice/PracticeRunner";

export default async function PracticeExercisePage({
  params,
}: {
  params: Promise<{ exerciseId: string }>;
}) {
  const { exerciseId } = await params;
  return <PracticeRunner exerciseId={exerciseId} />;
}
