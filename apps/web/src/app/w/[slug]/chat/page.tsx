import { ChatIndex } from "@/components/chat/channel-list";

export const metadata = { title: "Чаты" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

export default function ChatPage() {
  return <ChatIndex />;
}
