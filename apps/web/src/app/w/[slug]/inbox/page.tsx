import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Уведомления" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <PlannedSection
      title="Уведомления"
      stage="6. Личный кабинет"
      description="Входящие: назначения, упоминания и ответы в ваших ветках."
      workspaceSlug={slug}
    />
  );
}
