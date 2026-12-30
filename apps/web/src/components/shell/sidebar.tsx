"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronsUpDown, Settings } from "@/components/ui/icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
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

/** Ряд панели: в узкой панели круглый значок, в широкой и в меню телефона строка с подписью. */
const rowClass = (active: boolean, expanded: boolean) =>
  cn(
    "group relative flex h-11 items-center gap-3 rounded-full px-3 text-sm transition-colors duration-150",
    !expanded && "rail:size-11 rail:justify-center rail:px-0",
    active ? "bg-raised text-text shadow-raised font-medium" : "text-text hover:bg-surface-muted",
  );

const labelClass = (expanded: boolean) =>
  cn("min-w-0 flex-1 truncate", !expanded && "rail:sr-only");

function NavLink({
  item,
  active,
  expanded,
  count = 0,
  countLabel = "",
  strong = false,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  expanded: boolean;
  count?: number;
  countLabel?: string;
  /** Счётчик требует внимания: в узкой панели он остаётся видимым. */
  strong?: boolean;
  onNavigate?: () => void;
}) {
  const { slug } = useLive();
  const Icon = item.icon;
  return (
    <Link
      href={`/w/${slug}/${item.segment}`}
      aria-current={active ? "page" : undefined}
      data-tip={item.label}
      onClick={onNavigate}
      className={rowClass(active, expanded)}
    >
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      <span className={labelClass(expanded)}>{item.label}</span>
      {count > 0 ? (
        <span
          className={cn(
            "tabular text-xs",
            strong
              ? "bg-primary text-on-primary min-w-5 shrink-0 rounded-full px-1 text-center text-[11px] leading-5 font-semibold"
              : "text-muted",
            !expanded && (strong ? "rail:absolute rail:-top-0.5 rail:-right-0.5" : "rail:sr-only"),
          )}
        >
          <span className="sr-only">, </span>
          {count > 99 ? "99+" : count}
          <span className="sr-only"> {countLabel}</span>
        </span>
      ) : null}
    </Link>
  );
}

const PROJECT_LIMIT = 8;
/** Стеклянная капсула, в которой стоит группа значков. */
const PILL = "glass flex shrink-0 flex-col gap-0.5 rounded-[27px] p-1";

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
  const title = useId();
  const { projects, openTasks, unreadChats } = data;
  const counters: Record<string, Partial<Parameters<typeof NavLink>[0]>> = {
    "my-tasks": { count: openTasks, countLabel: "незавершённых" },
    chat: { count: unreadChats, countLabel: "непрочитанных", strong: true },
  };
  const favorites = projects.filter((project) => project.favorite);
  const shownProjects = (favorites.length > 0 ? favorites : projects).slice(0, PROJECT_LIMIT);
  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Разделы">
        <ul className={expanded ? "flex flex-col gap-0.5" : PILL}>
          {WORKSPACE_NAV.filter((item) => item.rail).map((item) => (
            <li key={item.key}>
              <NavLink
                item={item}
                expanded={expanded}
                active={
                  item.key === "projects"
                    ? // Открытый проект отмечен ниже, среди проектов.
                      pathname === `/w/${slug}/${item.segment}`
                    : isActive(pathname, `/w/${slug}/${item.segment}`)
                }
                onNavigate={onNavigate}
                {...counters[item.key]}
              />
            </li>
          ))}
        </ul>
      </nav>
      {shownProjects.length > 0 ? (
        <section aria-labelledby={title}>
          <h2
            id={title}
            className={cn(
              "text-muted px-3 pb-1 text-xs font-medium",
              expanded ? "pt-2" : "rail:sr-only",
            )}
          >
            {favorites.length > 0 ? "Избранные проекты" : "Проекты"}
          </h2>
          <ul className={expanded ? "flex flex-col gap-0.5" : PILL}>
            {shownProjects.map((project) => {
              const href = `/w/${slug}/projects/${project.key}`;
              const active = pathname === href;
              return (
                <li key={project.id}>
                  <HoverLink
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    data-tip={project.name}
                    className={rowClass(active, expanded)}
                  >
                    <ProjectTile
                      projectKey={project.key}
                      color={project.color}
                      className="size-6 rounded-full! text-[11px]"
                    />
                    <span className={labelClass(expanded)}>{project.name}</span>
                  </HoverLink>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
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
        "hover:bg-surface-muted flex h-11 min-w-0 items-center gap-2.5 rounded-2xl px-1.5 text-left transition-colors duration-150",
        variant === "sidebar" && "rail:px-0 rail:rounded-[15px] side:w-full",
        // На телефоне рядом четыре кнопки: названию отдаётся всё, что осталось.
        variant === "header" && "max-md:gap-2 max-md:px-1",
      )}
      aria-label={`Пространство: ${name}. Сменить пространство`}
      data-tip={`${name}. Сменить пространство`}
    >
      <span
        className={cn(
          "bg-action text-on-action grid shrink-0 place-items-center font-semibold",
          variant === "sidebar"
            ? "size-11 rounded-[15px] text-lg"
            : "size-8 rounded-[11px] text-sm",
        )}
      >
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
  expanded = false,
  onNavigate,
}: {
  expanded?: boolean;
  onNavigate?: () => void;
}) {
  const { slug } = useLive();
  const href = `/w/${slug}/settings`;
  const active = isActive(usePathname(), href);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      data-tip="Настройки"
      className={rowClass(active, expanded)}
    >
      <Settings className="size-5 shrink-0" aria-hidden="true" />
      <span className={labelClass(expanded)}>Настройки</span>
    </Link>
  );
}

/**
 * Подпись к значку узкой панели. Одна на всю панель и лежит поверх неё: внутри прокручиваемого
 * списка собственная подсказка каждого значка обрезалась бы.
 */
export function RailTip() {
  const anchor = useRef<HTMLSpanElement>(null);
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null);
  useEffect(() => {
    const rail = anchor.current?.parentElement;
    if (!rail) return;
    const show = (event: Event) => {
      const target = (event.target as Element).closest<HTMLElement>("[data-tip]");
      if (!target || (event.type === "focusin" && !target.matches(":focus-visible"))) {
        setTip(null);
        return;
      }
      const box = target.getBoundingClientRect();
      setTip({
        text: target.dataset.tip ?? "",
        top: box.top + box.height / 2,
        left: box.right + 14,
      });
    };
    const hide = () => setTip(null);
    const shows = ["pointerover", "focusin"];
    const hides = ["pointerleave", "focusout", "pointerdown"];
    for (const name of shows) rail.addEventListener(name, show);
    for (const name of hides) rail.addEventListener(name, hide);
    rail.addEventListener("scroll", hide, true);
    return () => {
      for (const name of shows) rail.removeEventListener(name, show);
      for (const name of hides) rail.removeEventListener(name, hide);
      rail.removeEventListener("scroll", hide, true);
    };
  }, []);
  return (
    <span ref={anchor} aria-hidden="true" className="side:hidden">
      {tip ? (
        <span
          style={{ top: tip.top, left: tip.left }}
          className="bg-action text-on-action animate-fade-in pointer-events-none fixed z-50 max-w-60 -translate-y-1/2 truncate rounded-full px-3 py-1.5 text-[13px] leading-[18px] font-medium"
        >
          {tip.text}
        </span>
      ) : null}
    </span>
  );
}
