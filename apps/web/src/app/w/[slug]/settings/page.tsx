import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Настройки" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <PlannedSection
      title="Настройки"
      stage="2. Команда"
      description="Профиль, внешний вид, уведомления и безопасность."
      workspaceSlug={slug}
    />
  );
}
