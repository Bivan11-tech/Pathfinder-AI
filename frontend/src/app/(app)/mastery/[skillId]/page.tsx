import { SkillMasteryDetail } from "@/components/features/mastery/SkillMasteryDetail";

export default async function MasterySkillPage({
  params,
}: {
  params: Promise<{ skillId: string }>;
}) {
  const { skillId } = await params;
  return <SkillMasteryDetail skillId={skillId} />;
}
