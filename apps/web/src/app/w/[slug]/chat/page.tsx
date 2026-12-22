import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Чаты" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <PlannedSection
      title="Чаты"
      stage="4. Общение"
      description="Каналы, ответы в ветках, реакции, упоминания и вложения."
      workspaceSlug={slug}
    />
  );
}
