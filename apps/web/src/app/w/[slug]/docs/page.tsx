import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Документы" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <PlannedSection
      title="Документы"
      stage="5. Документы"
      description="Дерево страниц, редактор, версии и связи с задачами."
      workspaceSlug={slug}
    />
  );
}
