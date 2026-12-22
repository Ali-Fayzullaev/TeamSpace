import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Мои задачи" };

export default function Page() {
  return (
    <PlannedSection
      title="Мои задачи"
      stage="6. Личный кабинет"
      description="Личный список задач с группами «Просрочено», «Сегодня», «Позже» и «Без срока»."
    />
  );
}
