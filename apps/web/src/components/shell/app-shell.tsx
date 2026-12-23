"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  ChevronsUpDown,
  Hash,
  Menu as MenuIcon,
  Monitor,
  Moon,
  MoreHorizontal,
  Sun,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { LogoMark } from "@/components/brand/logo";
import { NewDirectDialog, PeerAvatar } from "@/components/chat/direct";
import { Initials, PersonAvatar } from "@/components/chat/person-avatar";
import { useLive } from "@/components/live/live-provider";
import { ColorDot } from "@/components/projects/color";
import { SearchPalette } from "@/components/search/search-palette";
import {
  THEME_LABELS,
  THEME_PREFERENCES,
  type ThemePreference,
} from "@/components/theme/constants";
import { useTheme } from "@/components/theme/theme-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { fetchChannels } from "@/lib/chat/api";
import { clearDrafts } from "@/lib/chat/drafts";
import { rememberWorkspace } from "@/lib/last-workspace";
import { channelsKey, myTasksKey, notificationsKey, projectsKey } from "@/lib/live/members";
import { countMyTasks, countUnread, fetchNavProjects, type NavProject } from "@/lib/live/nav";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { useToast } from "@/components/ui/toast";
import { CreateMenu } from "./create-menu";
import { HoverLink } from "./hover-link";
import { WORKSPACE_NAV, type NavItem } from "./nav-items";

const THEME_ICONS: Record<ThemePreference, typeof Sun> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

type ShellProps = {
  workspaceName: string;
  userName: string;
  children: ReactNode;
};

function useHrefFor(workspaceSlug: string) {
  return (item: NavItem) => `/w/${workspaceSlug}/${item.segment}`;
}

function isActive(pathname: string, href: string) {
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

function SidebarLink({
  item,
  href,
  active,
  count = 0,
  countLabel = "",
  strong = false,
  onNavigate,
  expanded = false,
}: {
  item: NavItem;
  href: string;
  active: boolean;
  count?: number;
  countLabel?: string;
  /** Счётчик требует внимания: выделяется цветом и виден точкой в узкой панели. */
  strong?: boolean;
  onNavigate?: () => void;
  expanded?: boolean;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={item.label}
      onClick={onNavigate}
      className={cn(
        "group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm font-medium",
        "transition-colors duration-150",
        expanded ? "px-3 pointer-coarse:h-11" : "xl:px-3",
        active ? "bg-primary-soft text-primary" : "text-text hover:bg-surface-muted",
      )}
    >
      <Icon className="size-[18px] shrink-0" aria-hidden="true" strokeWidth={1.75} />
      <span className={cn("flex-1 truncate", expanded ? "inline" : "sr-only xl:not-sr-only")}>
        {item.label}
      </span>
      {strong && count > 0 && !expanded ? (
        <span
          aria-hidden="true"
          className="bg-primary absolute top-1.5 right-1.5 size-2 rounded-full xl:hidden"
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

/** Проекты и каналы в развёрнутой панели. */
function SidebarGroup({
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
      <div className="flex min-h-6 items-center justify-between pr-2 pb-1 pl-3">
        <h2 id={id} className="text-muted text-xs font-medium">
          {title}
        </h2>
        {action}
      </div>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}

const groupLink = (active: boolean) =>
  cn(
    "flex h-8 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors duration-150 pointer-coarse:h-11",
    active ? "bg-primary-soft text-primary font-medium" : "text-text hover:bg-surface-muted",
  );

const GROUP_LIMIT = 6;

function SidebarGroups({
  slug,
  pathname,
  projects,
  onNavigate,
}: {
  slug: string;
  pathname: string;
  projects: NavProject[];
  onNavigate?: () => void;
}) {
  const { workspaceId } = useLive();
  const { data: channels = [] } = useQuery({
    queryKey: channelsKey(workspaceId),
    queryFn: () => fetchChannels(workspaceId),
  });
  const favorites = projects.filter((project) => project.favorite);
  const shownProjects = favorites.length > 0 ? favorites : projects.slice(0, GROUP_LIMIT);
  const active = channels.filter((channel) => !channel.archived && channel.kind !== "direct");
  // Личные идут по времени последнего сообщения: так их отдаёт база.
  const direct = channels
    .filter((channel) => channel.kind === "direct" && !channel.dormant)
    .slice(0, GROUP_LIMIT);
  // Непрочитанные каналы поднимаются в видимую часть списка.
  const shownChannels = [
    ...active.filter((channel) => channel.unread > 0),
    ...active.filter((channel) => channel.unread === 0),
  ].slice(0, GROUP_LIMIT);
  return (
    <>
      {shownProjects.length > 0 ? (
        <SidebarGroup title={favorites.length > 0 ? "Избранные проекты" : "Проекты"}>
          {shownProjects.map((project) => {
            const href = `/w/${slug}/projects/${project.key}`;
            return (
              <li key={project.id}>
                <HoverLink
                  href={href}
                  onClick={onNavigate}
                  aria-current={pathname === href ? "page" : undefined}
                  className={groupLink(pathname === href)}
                >
                  <ColorDot color={project.color} className="mx-1 size-2" />
                  <span className="truncate">{project.name}</span>
                </HoverLink>
              </li>
            );
          })}
        </SidebarGroup>
      ) : null}
      {shownChannels.length > 0 ? (
        <SidebarGroup title="Каналы">
          {shownChannels.map((channel) => {
            const href = `/w/${slug}/chat/${channel.id}`;
            return (
              <li key={channel.id}>
                <HoverLink
                  href={href}
                  onClick={onNavigate}
                  aria-current={pathname === href ? "page" : undefined}
                  className={cn(
                    groupLink(pathname === href),
                    channel.unread > 0 && "font-semibold",
                  )}
                >
                  <Hash className="text-muted size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{channel.name}</span>
                  <Counter value={channel.unread} label="непрочитанных" />
                </HoverLink>
              </li>
            );
          })}
        </SidebarGroup>
      ) : null}
      <SidebarGroup
        title="Личные"
        action={
          <NewDirectDialog
            onOpened={onNavigate}
            className="text-muted size-6 rounded-md pointer-coarse:size-11"
          />
        }
      >
        {direct.map((channel) => {
          const href = `/w/${slug}/chat/${channel.id}`;
          return (
            <li key={channel.id}>
              <HoverLink
                href={href}
                onClick={onNavigate}
                aria-current={pathname === href ? "page" : undefined}
                className={cn(groupLink(pathname === href), channel.unread > 0 && "font-semibold")}
              >
                <PeerAvatar
                  name={channel.name}
                  userId={channel.peer_id}
                  className="size-5 text-[9px]"
                />
                <span className="min-w-0 flex-1 truncate">{channel.name}</span>
                <Counter value={channel.unread} label="непрочитанных" />
              </HoverLink>
            </li>
          );
        })}
      </SidebarGroup>
    </>
  );
}

const CONNECTION = {
  online: { label: "На связи", dot: "bg-success" },
  connecting: { label: "Подключаемся", dot: "bg-warning" },
  offline: { label: "Нет связи", dot: "bg-danger" },
} as const;

function ThemeMenu() {
  const { preference, setPreference } = useTheme();
  return (
    <>
      <MenuLabel>Тема</MenuLabel>
      {THEME_PREFERENCES.map((option) => {
        const Icon = THEME_ICONS[option];
        return (
          <MenuItem
            key={option}
            icon={<Icon className="size-4" />}
            onSelect={() => setPreference(option)}
          >
            {THEME_LABELS[option]}
            {preference === option ? <span className="sr-only"> (выбрано)</span> : null}
          </MenuItem>
        );
      })}
    </>
  );
}

function WorkspaceSwitcher({ name, expanded = false }: { name: string; expanded?: boolean }) {
  return (
    <Link
      href="/workspaces"
      className={cn(
        "hover:bg-surface-muted flex h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left",
        !expanded && "xl:px-2.5",
      )}
      aria-label={`Пространство: ${name}. Сменить пространство`}
      title={name}
    >
      <span className="bg-primary text-on-primary grid size-7 shrink-0 place-items-center rounded-md text-[13px] font-semibold">
        <Initials text={name.slice(0, 1).toUpperCase()} />
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-sm font-semibold",
          expanded ? "block" : "hidden xl:block",
        )}
      >
        {name}
      </span>
      <ChevronsUpDown
        className={cn("text-muted size-4", expanded ? "block" : "hidden xl:block")}
        aria-hidden="true"
      />
    </Link>
  );
}

function ProfileMenu({ userName, settingsHref }: { userName: string; settingsHref: string }) {
  const router = useRouter();
  const { userId } = useLive();
  const { notify } = useToast();
  async function signOut() {
    const { error } = await createSupabaseBrowserClient().auth.signOut();
    if (error) {
      notify({
        tone: "error",
        title: "Не удалось выйти",
        description: "Проверьте связь и попробуйте ещё раз.",
      });
      return;
    }
    clearDrafts();
    rememberWorkspace(null);
    router.replace("/login");
    router.refresh();
  }
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label="Меню профиля"
          className="hover:ring-border grid size-9 shrink-0 place-items-center rounded-full hover:ring-2 pointer-coarse:size-11"
        >
          <PersonAvatar name={userName} userId={userId} />
        </button>
      </MenuTrigger>
      <MenuContent label="Профиль" align="end">
        <div className="px-2.5 pt-2 pb-1">
          <p className="text-sm font-medium">{userName}</p>
        </div>
        <MenuSeparator />
        <MenuItem onSelect={() => router.push(settingsHref)}>Настройки профиля</MenuItem>
        <ThemeMenu />
        <MenuSeparator />
        <MenuItem onSelect={() => void signOut()}>Выйти из аккаунта</MenuItem>
      </MenuContent>
    </Menu>
  );
}

function MobileNav({
  slug,
  pathname,
  unread,
  onMore,
}: {
  slug: string;
  pathname: string;
  unread: number;
  onMore: () => void;
}) {
  const hrefFor = useHrefFor(slug);
  return (
    <nav
      aria-label="Основная навигация"
      className="border-border bg-surface/95 fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-5">
        {WORKSPACE_NAV.filter((item) => item.mobile).map((item) => {
          const href = hrefFor(item);
          const active = isActive(pathname, href);
          return (
            <li key={item.key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
                  active ? "text-primary" : "text-muted",
                )}
              >
                <item.icon className="size-5" aria-hidden="true" strokeWidth={1.75} />
                {item.label}
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onMore}
            className="text-muted flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium"
          >
            <span className="relative">
              <MoreHorizontal className="size-5" aria-hidden="true" strokeWidth={1.75} />
              {unread > 0 ? (
                <span
                  aria-hidden="true"
                  className="bg-primary absolute -top-0.5 -right-1 size-2 rounded-full"
                />
              ) : null}
            </span>
            Ещё
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Путь в верхней панели: раздел и открытый проект. */
function Breadcrumbs({
  slug,
  pathname,
  projects,
}: {
  slug: string;
  pathname: string;
  projects: NavProject[];
}) {
  const [, , , segment, object] = pathname.split("/");
  const section = WORKSPACE_NAV.find(
    (item) => item.segment === (segment === "tasks" ? "projects" : segment),
  );
  const project = projects.find((item) => segment === "projects" && item.key === object);
  if (!section) return null;
  return (
    <nav aria-label="Путь" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-2 text-sm">
        <li className="shrink-0">
          {object ? (
            <Link
              href={`/w/${slug}/${section.segment}`}
              className="text-muted hover:text-text font-medium"
            >
              {section.label}
            </Link>
          ) : (
            <span className="font-medium">{section.label}</span>
          )}
        </li>
        {project ? (
          <li className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className="text-muted">
              /
            </span>
            <span className="truncate font-medium">{project.name}</span>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}

export function AppShell({ workspaceName, userName, children }: ShellProps) {
  const { workspaceId, slug, userId, connection } = useLive();
  const pathname = usePathname();
  const hrefFor = useHrefFor(slug);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const closeDrawer = () => setDrawerOpen(false);

  useEffect(() => rememberWorkspace(slug), [slug]);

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

  const counters: Record<string, { count: number; countLabel: string; strong?: boolean }> = {
    "my-tasks": { count: openTasks, countLabel: "незавершённых" },
    inbox: { count: unread, countLabel: "непрочитанных", strong: true },
  };
  const navList = (onNavigate?: () => void, expanded = false) => (
    <nav aria-label="Разделы" className="flex flex-col gap-0.5">
      {WORKSPACE_NAV.map((item) => (
        <SidebarLink
          key={item.key}
          item={item}
          href={hrefFor(item)}
          active={isActive(pathname, hrefFor(item))}
          onNavigate={onNavigate}
          expanded={expanded}
          {...counters[item.key]}
        />
      ))}
    </nav>
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // По коду клавиши: в русской раскладке event.key равен «л».
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === "KeyK") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const status = CONNECTION[connection];
  return (
    <div className="bg-background text-text flex min-h-dvh" data-connection={connection}>
      <a
        href="#content"
        className="bg-surface focus:shadow-menu text-primary fixed top-3 left-3 z-[70] -translate-y-20 rounded-[var(--radius-control)] px-4 py-2.5 text-sm font-medium focus:translate-y-0"
      >
        К содержимому
      </a>
      <aside
        className="border-border bg-surface sticky top-0 hidden h-dvh w-[72px] shrink-0 flex-col border-r px-3 py-4 lg:flex xl:w-[248px] xl:px-3.5"
        aria-label="Боковая панель"
      >
        <div className="flex items-center gap-2.5 px-1 pb-4">
          <LogoMark className="text-primary" />
          <span className="hidden text-[17px] font-semibold tracking-[-0.02em] xl:inline">
            TeamSpace
          </span>
        </div>
        <WorkspaceSwitcher name={workspaceName} />
        <div className="-mx-1 mt-5 flex-1 overflow-y-auto px-1 pb-4">
          {navList()}
          <div className="hidden xl:block">
            <SidebarGroups slug={slug} pathname={pathname} projects={projects} />
          </div>
        </div>
        <div className="border-border flex items-center gap-2.5 border-t pt-3">
          <span className="relative">
            <PersonAvatar name={userName} userId={userId} className="size-8" />
            <span
              title={status.label}
              aria-hidden="true"
              className={cn(
                "border-surface absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2",
                status.dot,
              )}
            />
          </span>
          <span className="hidden min-w-0 flex-1 xl:block">
            <span className="block truncate text-sm leading-5 font-medium">{userName}</span>
            <span className="text-muted block text-xs">{status.label}</span>
          </span>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-surface/90 sticky top-0 z-20 flex h-16 items-center gap-2 border-b px-4 backdrop-blur md:gap-3 md:px-6">
          <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
            <DialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Открыть меню разделов"
                className="max-md:hidden lg:hidden pointer-coarse:size-11"
              >
                <MenuIcon className="size-5" aria-hidden="true" />
              </Button>
            </DialogTrigger>
            <DialogContent title="Разделы" size="sm" side="left">
              <div className="-mx-3 pb-6">
                <WorkspaceSwitcher name={workspaceName} expanded />
                <div className="mt-5">{navList(closeDrawer, true)}</div>
                <SidebarGroups
                  slug={slug}
                  pathname={pathname}
                  projects={projects}
                  onNavigate={closeDrawer}
                />
              </div>
            </DialogContent>
          </Dialog>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Breadcrumbs slug={slug} pathname={pathname} projects={projects} />
            <span role="status" className="shrink-0">
              {connection === "offline" ? (
                <span className="bg-warning-soft text-warning flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium">
                  <WifiOff className="size-3.5" aria-hidden="true" />
                  <span className="max-sm:sr-only">Нет связи</span>
                </span>
              ) : null}
            </span>
          </div>
          <SearchPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
          <CreateMenu projects={projects} />
          <Link
            href={`/w/${slug}/inbox`}
            aria-label={
              unread > 0 ? `Уведомления, ${unread} непрочитанных` : "Уведомления, новых нет"
            }
            className="text-muted hover:bg-surface-muted hover:text-text relative grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] max-md:hidden pointer-coarse:size-11"
          >
            <Bell className="size-5" aria-hidden="true" strokeWidth={1.75} />
            {unread > 0 ? (
              <span
                aria-hidden="true"
                className="bg-primary border-surface absolute top-2 right-2 size-2.5 rounded-full border-2"
              />
            ) : null}
          </Link>
          <ProfileMenu userName={userName} settingsHref={`/w/${slug}/settings`} />
        </header>

        <main
          id="content"
          tabIndex={-1}
          className="flex-1 px-4 pt-6 pb-24 outline-none md:px-8 md:pb-10 lg:pt-8"
        >
          {children}
        </main>
      </div>

      <MobileNav
        slug={slug}
        pathname={pathname}
        unread={unread}
        onMore={() => setDrawerOpen(true)}
      />
    </div>
  );
}
