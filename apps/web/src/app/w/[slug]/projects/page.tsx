import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Проекты" };

export default function Page() {
  return (
    <PlannedSection
      title="Проекты"
      stage="3. Проекты"
      description="Список проектов, доска и карточка задачи с историей и сроками."
    />
  );
}
