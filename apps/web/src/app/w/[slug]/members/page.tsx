import { PlannedSection } from "@/components/ui/planned-section";

export const metadata = { title: "Участники" };

export default function Page() {
  return (
    <PlannedSection
      title="Участники"
      stage="2. Команда"
      description="Состав пространства, роли, приглашения по ссылке."
    />
  );
}
