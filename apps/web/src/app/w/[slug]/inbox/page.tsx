import { Inbox } from "@/components/personal/inbox";
import { INBOX_FILTERS } from "@/lib/personal/notifications";

export const metadata = { title: "Уведомления" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string | string[] }>;
}) {
  const { filter } = await searchParams;
  return <Inbox filter={INBOX_FILTERS.find((key) => key === filter) ?? "all"} />;
}
