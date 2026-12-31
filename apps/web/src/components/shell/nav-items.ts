import {
  Bell,
  CircleCheckBig,
  FileText,
  FolderKanban,
  Home,
  MessageSquare,
  Search,
  Settings,
  Users,
  type AppIcon,
} from "@/components/ui/icons";

export type NavItem = {
  key: string;
  label: string;
  /** Сегмент маршрута внутри пространства: /w/[slug]/{segment}. */
  segment: string;
  icon: AppIcon;
  /** Есть ли раздел в боковой панели. Уведомления, поиск и настройки стоят в других местах каркаса. */
  rail?: boolean;
  /** Показывать ли в нижнем меню телефона (раздел 3.1 ТЗ, ширина 360–767 px). */
  mobile?: boolean;
};

export const WORKSPACE_NAV: readonly NavItem[] = [
  { key: "today", label: "Сегодня", segment: "today", icon: Home, rail: true, mobile: true },
  {
    key: "my-tasks",
    label: "Мои задачи",
    segment: "my-tasks",
    icon: CircleCheckBig,
    rail: true,
    mobile: true,
  },
  { key: "chat", label: "Чаты", segment: "chat", icon: MessageSquare, rail: true, mobile: true },
  { key: "projects", label: "Проекты", segment: "projects", icon: FolderKanban, rail: true },
  { key: "docs", label: "Документы", segment: "docs", icon: FileText, rail: true, mobile: true },
  { key: "members", label: "Участники", segment: "members", icon: Users, rail: true },
  { key: "inbox", label: "Уведомления", segment: "inbox", icon: Bell },
  { key: "search", label: "Поиск", segment: "search", icon: Search },
  { key: "settings", label: "Настройки", segment: "settings", icon: Settings },
];
