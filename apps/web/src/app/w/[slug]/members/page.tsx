import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Участники" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <PlannedSection
      title="Участники"
      stage="2. Команда"
      description="Состав пространства, роли, приглашения по ссылке."
      workspaceSlug={slug}
    />
  );
}
