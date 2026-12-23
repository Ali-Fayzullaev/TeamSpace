"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronsUpDown, FolderKanban, Hash, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, type ReactNode } from "react";
import { CreateChannelDialog } from "@/components/chat/create-channel-dialog";
import { NewDirectDialog, PeerAvatar } from "@/components/chat/direct";
import { Initials } from "@/components/chat/person-avatar";
import { useLive } from "@/components/live/live-provider";
import { ProjectTile } from "@/components/projects/color";
import { cn } from "@/components/ui/cn";
import { fetchChannels } from "@/lib/chat/api";
import type { ChatChannel } from "@/lib/chat/types";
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
    active ? "bg-raised text-text shadow-raised font-medium" : "text-text hover:bg-surface-muted",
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
      className={cn(rowClass(active), !expanded && "max-xl:h-10 max-xl:justify-center")}
    >
      <Icon
        className={cn("size-[18px] shrink-0", active ? "text-primary" : "text-muted")}
        aria-hidden="true"
        strokeWidth={1.75}
      />
      <span className={cn("flex-1 truncate", !expanded && "sr-only xl:not-sr-only")}>
        {item.label}
      </span>
      {dot && !expanded ? (
        <span
          aria-hidden="true"
          className="bg-primary ring-background absolute top-2 right-2.5 size-2 rounded-full ring-2 xl:hidden"
        />
      ) : null}
      <span className={expanded ? "contents" : "hidden xl:contents"}>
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

/** Проекты, каналы и личные переписки в развёрнутой панели. */
function Group({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-5">
      <div className="flex min-h-7 items-center justify-between pr-1 pl-2">
        <h2 id={id} className="text-muted text-xs font-medium">
          {title}
        </h2>
        {action}
      </div>
      <ul className="flex flex-col gap-px">{children}</ul>
    </section>
  );
}

const GROUP_ACTION = "text-muted hover:text-text size-6! rounded-md! pointer-coarse:size-11!";
const GROUP_LIMIT = 8;

function ChannelRow({
  channel,
  onNavigate,
  children,
}: {
  channel: ChatChannel;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  const { slug } = useLive();
  const href = `/w/${slug}/chat/${channel.id}`;
  const active = usePathname() === href;
  return (
    <li>
      <HoverLink
        href={href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(rowClass(active), channel.unread > 0 && "font-semibold")}
      >
        {children}
        <span className="min-w-0 flex-1 truncate">{channel.name}</span>
        <Counter value={channel.unread} label="непрочитанных" />
      </HoverLink>
    </li>
  );
}

/** Непрочитанные поднимаются в видимую часть списка. */
const unreadFirst = (channels: ChatChannel[]) => [
  ...channels.filter((channel) => channel.unread > 0),
  ...channels.filter((channel) => channel.unread === 0),
];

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
  const { slug, role, archived } = useLive();
  const pathname = usePathname();
  const { projects, channels, unread, openTasks, unreadChats } = data;
  const counters: Record<string, Partial<Parameters<typeof NavLink>[0]>> = {
    "my-tasks": { count: openTasks, countLabel: "незавершённых" },
    inbox: { count: unread, countLabel: "непрочитанных", strong: true, dot: unread > 0 },
    // В развёрнутой панели непрочитанное видно у самих каналов.
    chat: { dot: unreadChats > 0 },
  };
  const links = (place: NavItem["place"]) => (
    <ul className="flex flex-col gap-px">
      {WORKSPACE_NAV.filter((item) => item.place === place).map((item) => (
        <li key={item.key}>
          <NavLink
            item={item}
            expanded={expanded}
            active={
              item.key === "projects" || item.key === "chat"
                ? // Открытый проект или канал отмечен в своём списке ниже.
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
  // Канал проекта открывают из самого проекта: здесь он виден, пока в нём есть новое или он открыт.
  const open = unreadFirst(
    channels.filter(
      (channel) =>
        !channel.archived &&
        (channel.kind === "general" ||
          channel.kind === "custom" ||
          (channel.kind === "project" &&
            (channel.unread > 0 || pathname === `/w/${slug}/chat/${channel.id}`))),
    ),
  );
  // Личные идут по времени последнего сообщения: так их отдаёт база.
  const direct = channels
    .filter((channel) => channel.kind === "direct" && !channel.dormant)
    .slice(0, GROUP_LIMIT);
  const canManage = !archived && (role === "owner" || role === "admin");
  return (
    <>
      <nav aria-label="Разделы" className="flex flex-col gap-3">
        {links("personal")}
        <div className={cn("bg-border mx-2 h-px", !expanded ? "xl:hidden" : "hidden")} />
        {links("team")}
      </nav>
      <div className={expanded ? "" : "hidden xl:block"}>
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
        {open.length > 0 ? (
          <Group
            title="Каналы"
            action={
              canManage ? (
                <CreateChannelDialog className={GROUP_ACTION} onOpened={onNavigate} />
              ) : null
            }
          >
            {open.slice(0, GROUP_LIMIT).map((channel) => (
              <ChannelRow key={channel.id} channel={channel} onNavigate={onNavigate}>
                {channel.kind === "project" ? (
                  <FolderKanban className="text-muted mx-0.5 size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Hash className="text-muted mx-0.5 size-4 shrink-0" aria-hidden="true" />
                )}
              </ChannelRow>
            ))}
            {open.length > GROUP_LIMIT ? (
              <li>
                <Link
                  href={`/w/${slug}/chat`}
                  onClick={onNavigate}
                  className={cn(rowClass(false), "text-muted pl-9 text-[13px]")}
                >
                  Ещё {open.length - GROUP_LIMIT}
                </Link>
              </li>
            ) : null}
          </Group>
        ) : null}
        <Group
          title="Личные"
          action={<NewDirectDialog onOpened={onNavigate} className={GROUP_ACTION} />}
        >
          {direct.map((channel) => (
            <ChannelRow key={channel.id} channel={channel} onNavigate={onNavigate}>
              <PeerAvatar
                name={channel.name}
                userId={channel.peer_id}
                className="size-5 text-[9px]"
              />
            </ChannelRow>
          ))}
          {direct.length === 0 ? (
            <li className="text-muted px-2 py-1 text-xs leading-[18px]">
              Напишите коллеге: чат увидите вы двое.
            </li>
          ) : null}
        </Group>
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
  const label = variant === "sidebar" ? "hidden xl:block" : "block";
  return (
    <Link
      href="/workspaces"
      className={cn(
        "hover:bg-surface-muted flex h-10 min-w-0 items-center gap-2.5 rounded-lg px-1.5 text-left transition-colors duration-150 pointer-coarse:h-11",
        variant === "sidebar" && "max-xl:justify-center xl:flex-1",
      )}
      aria-label={`Пространство: ${name}. Сменить пространство`}
      title={name}
    >
      <span className="bg-primary text-on-primary grid size-7 shrink-0 place-items-center rounded-lg text-[13px] font-semibold">
        <Initials text={name.slice(0, 1).toUpperCase()} />
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]",
          label,
          variant === "header" && "max-[374px]:hidden",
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
          ? "bg-surface border-border hover:border-border-strong border xl:w-auto xl:min-w-0 xl:flex-1 xl:justify-start xl:px-2.5"
          : "hover:bg-surface-muted",
      )}
    >
      <Search className="size-[18px] shrink-0" aria-hidden="true" strokeWidth={1.75} />
      <span
        className={cn("flex-1 truncate text-left", wide ? "sr-only xl:not-sr-only" : "sr-only")}
      >
        Поиск
      </span>
      {wide ? (
        <kbd className="tabular hidden text-xs xl:inline" aria-hidden="true">
          Ctrl K
        </kbd>
      ) : null}
    </button>
  );
}
