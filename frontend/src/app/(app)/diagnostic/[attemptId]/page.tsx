import { DiagnosticAttemptRunner } from "@/components/features/diagnostic/DiagnosticAttemptRunner";

export default async function DiagnosticAttemptPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const { attemptId } = await params;
  return <DiagnosticAttemptRunner attemptId={attemptId} />;
}
