import {
  Bell,
  CheckSquare,
  FileText,
  FolderKanban,
  Home,
  MessageSquare,
  Search,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  key: string;
  label: string;
  /** Сегмент маршрута внутри пространства: /w/[slug]/{segment}. */
  segment: string;
  icon: LucideIcon;
  /** Показывать ли в нижнем меню телефона (раздел 3.1 ТЗ, ширина 360–767 px). */
  mobile: boolean;
};

export const WORKSPACE_NAV: readonly NavItem[] = [
  { key: "today", label: "Сегодня", segment: "today", icon: Home, mobile: true },
  { key: "my-tasks", label: "Мои задачи", segment: "my-tasks", icon: CheckSquare, mobile: true },
  { key: "projects", label: "Проекты", segment: "projects", icon: FolderKanban, mobile: false },
  { key: "chat", label: "Чаты", segment: "chat", icon: MessageSquare, mobile: true },
  { key: "docs", label: "Документы", segment: "docs", icon: FileText, mobile: true },
  { key: "inbox", label: "Уведомления", segment: "inbox", icon: Bell, mobile: false },
  { key: "search", label: "Поиск", segment: "search", icon: Search, mobile: false },
  { key: "members", label: "Участники", segment: "members", icon: Users, mobile: false },
  { key: "settings", label: "Настройки", segment: "settings", icon: Settings, mobile: false },
];
