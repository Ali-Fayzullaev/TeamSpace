import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Проекты" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <PlannedSection
      title="Проекты"
      stage="3. Проекты"
      description="Список проектов, доска и карточка задачи с историей и сроками."
      workspaceSlug={slug}
    />
  );
}
