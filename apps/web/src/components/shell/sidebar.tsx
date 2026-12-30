"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronsUpDown, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, type ReactNode } from "react";
import { Initials } from "@/components/chat/person-avatar";
import { useLive } from "@/components/live/live-provider";
import { ProjectTile } from "@/components/projects/color";
import { cn } from "@/components/ui/cn";
import { fetchChannels } from "@/lib/chat/api";
import { channelsKey, myTasksKey, notificationsKey, projectsKey } from "@/lib/live/members";
import { countMyTasks, countUnread, fetchNavProjects } from "@/lib/live/nav";
import { HoverLink } from "./hover-link";
import { WORKSPACE_NAV, type NavItem } from "./nav-items";

/** Счётчики и списки панели. Запросы общие: телефон, планшет и панель читают один кэш. */
export function useShellData() {
  const { workspaceId, userId } = useLive();
  const { data: unread = 0 } = useQuery({
    queryKey: [...notificationsKey(workspaceId), "unread"],
    queryFn: () => countUnread(workspaceId),
  });
  const { data: openTasks = 0 } = useQuery({
    queryKey: [...myTasksKey(workspaceId), "count"],
    queryFn: () => countMyTasks(workspaceId, userId),
  });
  const { data: projects = [] } = useQuery({
    queryKey: projectsKey(workspaceId),
    queryFn: () => fetchNavProjects(workspaceId),
  });
  const { data: channels = [] } = useQuery({
    queryKey: channelsKey(workspaceId),
    queryFn: () => fetchChannels(workspaceId),
  });
  const unreadChats = channels
    .filter((channel) => !channel.archived)
    .reduce((sum, channel) => sum + channel.unread, 0);
  return { unread, openTasks, projects, channels, unreadChats };
}

export type ShellData = ReturnType<typeof useShellData>;

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Counter({ value, label }: { value: number; label: string }) {
  if (value === 0) return null;
  return (
    <span className="bg-primary text-on-primary tabular min-w-5 shrink-0 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold">
      <span aria-hidden="true">{value > 99 ? "99+" : value}</span>
      <span className="sr-only">
        , {value} {label}
      </span>
    </span>
  );
}

const rowClass = (active: boolean) =>
  cn(
    "group relative flex h-8 items-center gap-2.5 rounded-lg px-2 text-sm transition-colors duration-150 pointer-coarse:h-11",
    active ? "bg-raised text-text shadow-raised font-medium" : "text-text hover:bg-surface/60",
  );

function NavLink({
  item,
  active,
  expanded,
  count = 0,
  countLabel = "",
  strong = false,
  dot = false,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  expanded: boolean;
  count?: number;
  countLabel?: string;
  /** Счётчик требует внимания: выделяется цветом. */
  strong?: boolean;
  /** Точка в узкой панели, где счётчику нет места. */
  dot?: boolean;
  onNavigate?: () => void;
}) {
  const { slug } = useLive();
  const Icon = item.icon;
  return (
    <Link
      href={`/w/${slug}/${item.segment}`}
      aria-current={active ? "page" : undefined}
      title={item.label}
      onClick={onNavigate}
      className={cn(
        rowClass(active),
        !expanded && "rail:h-12 rail:flex-col rail:justify-center rail:gap-1 rail:px-0",
      )}
    >
      <Icon
        className={cn("size-[18px] shrink-0", active ? "text-primary" : "text-muted")}
        aria-hidden="true"
        strokeWidth={1.75}
      />
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          !expanded && "rail:flex-none rail:text-[11px] rail:leading-3 rail:tracking-[-0.01em]",
        )}
      >
        {item.label}
      </span>
      {dot && !expanded ? (
        <span
          aria-hidden="true"
          className="bg-primary ring-background side:hidden absolute top-1.5 right-5 size-2 rounded-full ring-2"
        />
      ) : null}
      <span className={expanded ? "contents" : "side:contents hidden"}>
        {strong ? (
          <Counter value={count} label={countLabel} />
        ) : count > 0 ? (
          <span className="text-muted tabular text-xs">
            <span className="sr-only">, </span>
            {count}
            <span className="sr-only"> {countLabel}</span>
          </span>
        ) : null}
      </span>
    </Link>
  );
}

/** Группа ссылок в развёрнутой панели. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-5">
      <div className="flex min-h-7 items-center justify-between pr-1 pl-2">
        <h2 id={id} className="text-muted text-xs font-medium">
          {title}
        </h2>
      </div>
      <ul className="flex flex-col gap-px">{children}</ul>
    </section>
  );
}

const GROUP_LIMIT = 8;

export function SidebarBody({
  data,
  expanded,
  onNavigate,
}: {
  data: ShellData;
  /** Меню по кнопке на планшете и телефоне: подписи видны всегда. */
  expanded: boolean;
  onNavigate?: () => void;
}) {
  const { slug } = useLive();
  const pathname = usePathname();
  const { projects, unread, openTasks, unreadChats } = data;
  const counters: Record<string, Partial<Parameters<typeof NavLink>[0]>> = {
    "my-tasks": { count: openTasks, countLabel: "незавершённых" },
    inbox: { count: unread, countLabel: "непрочитанных", strong: true, dot: unread > 0 },
    chat: {
      count: unreadChats,
      countLabel: "непрочитанных",
      strong: true,
      dot: unreadChats > 0,
    },
  };
  const links = (place: NavItem["place"]) => (
    <ul className="flex flex-col gap-px">
      {WORKSPACE_NAV.filter((item) => item.place === place).map((item) => (
        <li key={item.key}>
          <NavLink
            item={item}
            expanded={expanded}
            active={
              item.key === "projects"
                ? // Открытый проект отмечен в своём списке ниже.
                  pathname === `/w/${slug}/${item.segment}`
                : isActive(pathname, `/w/${slug}/${item.segment}`)
            }
            onNavigate={onNavigate}
            {...counters[item.key]}
          />
        </li>
      ))}
    </ul>
  );
  const favorites = projects.filter((project) => project.favorite);
  const shownProjects = favorites.length > 0 ? favorites : projects.slice(0, GROUP_LIMIT);
  return (
    <>
      <nav aria-label="Разделы" className="flex flex-col gap-3">
        {links("personal")}
        <div className={cn("bg-border mx-2 h-px", !expanded ? "side:hidden" : "hidden")} />
        {links("team")}
      </nav>
      <div className={expanded ? "" : "side:block hidden"}>
        {shownProjects.length > 0 ? (
          <Group title={favorites.length > 0 ? "Избранные проекты" : "Проекты"}>
            {shownProjects.map((project) => {
              const href = `/w/${slug}/projects/${project.key}`;
              const active = pathname === href;
              return (
                <li key={project.id}>
                  <HoverLink
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={rowClass(active)}
                  >
                    <ProjectTile projectKey={project.key} color={project.color} />
                    <span className="truncate">{project.name}</span>
                  </HoverLink>
                </li>
              );
            })}
          </Group>
        ) : null}
      </div>
    </>
  );
}

export function WorkspaceSwitcher({
  name,
  variant,
}: {
  name: string;
  variant: "sidebar" | "header" | "drawer";
}) {
  const label = variant === "sidebar" ? "hidden side:block" : "block";
  return (
    <Link
      href="/workspaces"
      className={cn(
        "hover:bg-surface-muted flex h-10 min-w-0 items-center gap-2.5 rounded-lg px-1.5 text-left transition-colors duration-150 pointer-coarse:h-11",
        variant === "sidebar" && "rail:justify-center side:flex-1",
        // На телефоне рядом четыре кнопки: названию отдаётся всё, что осталось.
        variant === "header" && "max-md:gap-2 max-md:px-1",
      )}
      aria-label={`Пространство: ${name}. Сменить пространство`}
      title={name}
    >
      <span className="bg-board grid size-8 shrink-0 place-items-center rounded-[10px_10px_10px_3px] text-sm font-semibold text-white">
        <Initials text={name.slice(0, 1).toUpperCase()} />
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]",
          label,
          variant === "header" && "max-[374px]:hidden max-md:text-sm",
        )}
      >
        {name}
      </span>
      <ChevronsUpDown className={cn("text-muted size-4 shrink-0", label)} aria-hidden="true" />
    </Link>
  );
}

export function SettingsLink({
  className,
  onNavigate,
}: {
  className?: string;
  onNavigate?: () => void;
}) {
  const { slug } = useLive();
  const href = `/w/${slug}/settings`;
  const active = isActive(usePathname(), href);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-label="Настройки"
      aria-current={active ? "page" : undefined}
      title="Настройки"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg transition-colors duration-150 pointer-coarse:size-11",
        active
          ? "bg-raised text-primary shadow-raised"
          : "text-muted hover:bg-surface-muted hover:text-text",
        className,
      )}
    >
      <Settings className="size-[18px]" aria-hidden="true" strokeWidth={1.75} />
    </Link>
  );
}

/** Кнопка быстрого поиска: поле в широкой панели, значок в узких местах. */
export function SearchButton({
  onClick,
  variant,
}: {
  onClick: () => void;
  variant: "sidebar" | "icon";
}) {
  const wide = variant === "sidebar";
  return (
    <button
      type="button"
      aria-keyshortcuts="Control+K Meta+K"
      aria-haspopup="dialog"
      title="Поиск, Ctrl K"
      onClick={onClick}
      className={cn(
        "text-muted hover:text-text flex size-9 shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] text-sm transition-colors duration-150 pointer-coarse:size-11",
        wide
          ? "bg-surface border-border hover:border-border-strong side:w-auto side:min-w-0 side:flex-1 side:justify-start side:px-2.5 border"
          : "hover:bg-surface-muted",
      )}
    >
      <Search className="size-[18px] shrink-0" aria-hidden="true" strokeWidth={1.75} />
      <span
        className={cn("flex-1 truncate text-left", wide ? "side:not-sr-only sr-only" : "sr-only")}
      >
        Поиск
      </span>
      {wide ? (
        <kbd className="tabular side:inline hidden text-xs" aria-hidden="true">
          Ctrl K
        </kbd>
      ) : null}
    </button>
  );
}
