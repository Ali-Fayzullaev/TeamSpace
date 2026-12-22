import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Чаты" };

export default function Page() {
  return (
    <PlannedSection
      title="Чаты"
      stage="4. Общение"
      description="Каналы, ответы в ветках, реакции, упоминания и вложения."
    />
  );
}
