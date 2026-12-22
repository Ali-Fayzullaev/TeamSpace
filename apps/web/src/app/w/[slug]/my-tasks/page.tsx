import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Мои задачи" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <PlannedSection
      title="Мои задачи"
      stage="6. Личный кабинет"
      description="Личный список задач с группами «Просрочено», «Сегодня», «Позже» и «Без срока»."
      workspaceSlug={slug}
    />
  );
}
