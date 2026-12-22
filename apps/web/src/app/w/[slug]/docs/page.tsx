import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Документы" };

export default function Page() {
  return (
    <PlannedSection
      title="Документы"
      stage="5. Документы"
      description="Дерево страниц, редактор, версии и связи с задачами."
    />
  );
}
