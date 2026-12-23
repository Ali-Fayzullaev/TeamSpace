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
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  key: string;
  label: string;
  /** Сегмент маршрута внутри пространства: /w/[slug]/{segment}. */
  segment: string;
  icon: LucideIcon;
  /** Место в боковой панели: личное сверху, общее ниже. Без места раздел открывают иначе. */
  place?: "personal" | "team";
  /** Показывать ли в нижнем меню телефона (раздел 3.1 ТЗ, ширина 360–767 px). */
  mobile: boolean;
};

export const WORKSPACE_NAV: readonly NavItem[] = [
  { key: "today", label: "Сегодня", segment: "today", icon: Home, place: "personal", mobile: true },
  {
    key: "my-tasks",
    label: "Мои задачи",
    segment: "my-tasks",
    icon: CircleCheckBig,
    place: "personal",
    mobile: true,
  },
  {
    key: "inbox",
    label: "Уведомления",
    segment: "inbox",
    icon: Bell,
    place: "personal",
    mobile: false,
  },
  {
    key: "projects",
    label: "Проекты",
    segment: "projects",
    icon: FolderKanban,
    place: "team",
    mobile: false,
  },
  {
    key: "chat",
    label: "Чаты",
    segment: "chat",
    icon: MessageSquare,
    place: "team",
    mobile: true,
  },
  {
    key: "docs",
    label: "Документы",
    segment: "docs",
    icon: FileText,
    place: "team",
    mobile: true,
  },
  {
    key: "members",
    label: "Участники",
    segment: "members",
    icon: Users,
    place: "team",
    mobile: false,
  },
  { key: "search", label: "Поиск", segment: "search", icon: Search, mobile: false },
  { key: "settings", label: "Настройки", segment: "settings", icon: Settings, mobile: false },
];
