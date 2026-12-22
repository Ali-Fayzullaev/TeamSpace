import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Настройки" };

export default function Page() {
  return (
    <PlannedSection
      title="Настройки"
      stage="2. Команда"
      description="Профиль, внешний вид, уведомления и безопасность."
    />
  );
}
