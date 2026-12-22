import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Поиск" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <PlannedSection
      title="Поиск"
      stage="6. Личный кабинет"
      description="Поиск по задачам, сообщениям и документам с учётом прав доступа."
      workspaceSlug={slug}
    />
  );
}
