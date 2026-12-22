"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu as MenuIcon,
  Monitor,
  Moon,
  MoreHorizontal,
  Search,
  Sun,
  ChevronsUpDown,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Logo, LogoMark } from "@/components/brand/logo";
import {
  THEME_LABELS,
  THEME_PREFERENCES,
  type ThemePreference,
} from "@/components/theme/constants";
import { useTheme } from "@/components/theme/theme-provider";
import { clearDrafts } from "@/lib/chat/drafts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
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
import { WORKSPACE_NAV, type NavItem } from "./nav-items";

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

const THEME_ICONS: Record<ThemePreference, typeof Sun> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

type ShellProps = {
  workspaceSlug: string;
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

function SidebarLink({
  item,
  href,
  active,
  onNavigate,
  expanded = false,
}: {
  item: NavItem;
  href: string;
  active: boolean;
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
        "group flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm font-medium",
        "transition-colors duration-150",
        expanded ? "px-3" : "xl:px-3",
        active ? "bg-primary-soft text-primary" : "text-text hover:bg-surface-muted",
      )}
    >
      <Icon className="size-[18px] shrink-0" aria-hidden="true" strokeWidth={1.75} />
      <span className={cn("truncate", expanded ? "inline" : "hidden xl:inline")}>{item.label}</span>
      {expanded ? null : <span className="sr-only xl:hidden">{item.label}</span>}
    </Link>
  );
}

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
        {name.slice(0, 1).toUpperCase()}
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

function CommandPalette({
  slug,
  open,
  onOpenChange,
}: {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const hrefFor = useHrefFor(slug);
  const items = WORKSPACE_NAV.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery("");
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className="border-border bg-surface text-muted hover:border-primary/40 flex h-9 w-full max-w-[360px] items-center gap-2 rounded-[var(--radius-control)] border px-3 text-sm"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate text-left">Перейти к разделу</span>
          <kbd className="border-border tabular hidden rounded border px-1.5 text-xs sm:inline">
            Ctrl K
          </kbd>
        </button>
      </DialogTrigger>
      <DialogContent
        title="Перейти к разделу"
        description="Введите название раздела и нажмите Enter."
        size="sm"
      >
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && items[0]) {
              event.preventDefault();
              onOpenChange(false);
              router.push(hrefFor(items[0]));
            }
          }}
          aria-label="Название раздела"
          placeholder="Например, «Мои задачи»"
          className="border-border bg-background focus:border-primary h-10 w-full rounded-[var(--radius-control)] border px-3 text-sm outline-none"
        />
        <ul className="mt-3 flex flex-col gap-1">
          {items.length === 0 ? (
            <li className="text-muted px-3 py-6 text-center text-sm">Ничего не найдено</li>
          ) : (
            items.map((item) => (
              <li key={item.key}>
                <Link
                  href={hrefFor(item)}
                  onClick={() => onOpenChange(false)}
                  className="hover:bg-surface-muted flex items-center gap-3 rounded-lg px-3 py-2 text-sm"
                >
                  <item.icon className="text-muted size-4" aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            ))
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function ProfileMenu({ userName, settingsHref }: { userName: string; settingsHref: string }) {
  const router = useRouter();
  async function signOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    clearDrafts();
    router.replace("/login");
    router.refresh();
  }
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label="Меню профиля"
          className="bg-surface-muted text-text hover:ring-border grid size-9 place-items-center rounded-full text-[13px] font-semibold hover:ring-2"
        >
          {initialsOf(userName)}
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
  onMore,
}: {
  slug: string;
  pathname: string;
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
            <MoreHorizontal className="size-5" aria-hidden="true" strokeWidth={1.75} />
            Ещё
          </button>
        </li>
      </ul>
    </nav>
  );
}

export function AppShell({ workspaceSlug, workspaceName, userName, children }: ShellProps) {
  const pathname = usePathname();
  const hrefFor = useHrefFor(workspaceSlug);
  const navList = (onNavigate?: () => void, expanded = false) => (
    <nav aria-label="Разделы" className="flex flex-col gap-0.5">
      {WORKSPACE_NAV.map((item) => {
        const href = hrefFor(item);
        return (
          <SidebarLink
            key={item.key}
            item={item}
            href={href}
            active={isActive(pathname, href)}
            onNavigate={onNavigate}
            expanded={expanded}
          />
        );
      })}
    </nav>
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const closeDrawer = () => setDrawerOpen(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="bg-background text-text flex min-h-dvh">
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
        <div className="mt-5 flex-1 overflow-y-auto">{navList()}</div>
        <div className="border-border flex items-center gap-2 border-t pt-3">
          <span className="bg-surface-muted grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold">
            {initialsOf(userName)}
          </span>
          <span className="hidden min-w-0 flex-1 truncate text-sm xl:block">{userName}</span>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-surface/90 sticky top-0 z-20 flex h-16 items-center gap-3 border-b px-4 backdrop-blur md:px-6">
          <div className="hidden md:block lg:hidden">
            <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
              <DialogTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Открыть меню разделов">
                  <MenuIcon className="size-5" aria-hidden="true" />
                </Button>
              </DialogTrigger>
              <DialogContent title="Разделы" size="sm" side="left">
                <div className="px-3 pb-6">
                  <WorkspaceSwitcher name={workspaceName} expanded />
                  <div className="mt-5">{navList(closeDrawer, true)}</div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
          <div className="text-muted hidden min-w-0 flex-1 items-center gap-2 text-sm md:flex">
            <Logo showWordmark={false} className="lg:hidden" />
            <span className="truncate">{workspaceName}</span>
          </div>
          <div className="flex min-w-0 flex-1 justify-end gap-2 md:flex-none">
            <CommandPalette slug={workspaceSlug} open={paletteOpen} onOpenChange={setPaletteOpen} />
            <ProfileMenu userName={userName} settingsHref={`/w/${workspaceSlug}/settings`} />
          </div>
        </header>

        <main className="flex-1 px-4 pt-6 pb-24 md:px-8 md:pb-10 lg:pt-8">{children}</main>
      </div>

      <MobileNav slug={workspaceSlug} pathname={pathname} onMore={() => setDrawerOpen(true)} />
    </div>
  );
}
