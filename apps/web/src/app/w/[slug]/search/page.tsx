import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Поиск" };

export default function Page() {
  return (
    <PlannedSection
      title="Поиск"
      stage="6. Личный кабинет"
      description="Поиск по задачам, сообщениям и документам с учётом прав доступа."
    />
  );
}
