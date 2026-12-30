"use client";

import { Menu as MenuIcon, MoreHorizontal, WifiOff } from "@/components/ui/icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLive } from "@/components/live/live-provider";
import { DesktopAlerts } from "@/components/personal/desktop-alerts";
import { SearchPalette } from "@/components/search/search-palette";
import { Button } from "@/components/ui/button";
import { Resizer } from "@/components/ui/resizer";
import { cn } from "@/components/ui/cn";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { rememberWorkspace } from "@/lib/last-workspace";
import { CreateMenu } from "./create-menu";
import { WORKSPACE_NAV } from "./nav-items";
import { ProfileMenu } from "./profile-menu";
import { InboxLink, SearchButton, ShellContext } from "./shell-tools";
import {
  RailTip,
  SettingsLink,
  SidebarBody,
  WorkspaceSwitcher,
  isActive,
  useShellData,
} from "./sidebar";

function MobileNav({ unreadChats, onMore }: { unreadChats: number; onMore: () => void }) {
  const { slug } = useLive();
  const pathname = usePathname();
  const tab =
    "flex h-[60px] w-full flex-col items-center justify-center gap-0.5 rounded-full text-[11px] leading-[14px] font-medium";
  return (
    <nav
      aria-label="Основная навигация"
      className="frost border-glass-line shadow-menu fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 rounded-full border p-1 md:hidden"
    >
      <ul className="grid grid-cols-5">
        {WORKSPACE_NAV.filter((item) => item.mobile).map((item) => {
          const href = `/w/${slug}/${item.segment}`;
          const active = isActive(pathname, href);
          return (
            <li key={item.key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(tab, active ? "bg-raised text-text shadow-raised" : "text-muted")}
              >
                <span className="relative">
                  <item.icon className="size-[22px]" aria-hidden="true" />
                  {item.key === "chat" && unreadChats > 0 ? (
                    <span
                      aria-hidden="true"
                      className="bg-primary text-on-primary tabular absolute -top-1.5 left-3.5 min-w-[18px] rounded-full px-1 text-center text-[10px] leading-[18px] font-semibold"
                    >
                      {unreadChats > 99 ? "99+" : unreadChats}
                    </span>
                  ) : null}
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
        <li>
          <button type="button" onClick={onMore} className={cn(tab, "text-muted")}>
            <MoreHorizontal className="size-[22px]" aria-hidden="true" />
            Ещё
          </button>
        </li>
      </ul>
    </nav>
  );
}

/**
 * Каркас: узкая стеклянная панель значков и содержимое прямо на общем фоне. Верх каждого экрана
 * одинаковый (PageHeader): название, поиск, уведомления и главное действие. Экран с пометкой
 * data-bare сам раскладывает стеклянные панели, остальным каркас даёт одну общую.
 */
export function AppShell({
  workspaceName,
  userName,
  children,
}: {
  workspaceName: string;
  userName: string;
  children: ReactNode;
}) {
  const { slug, connection } = useLive();
  const pathname = usePathname();
  // Рядом с чатами стоит их список, поэтому там у боковой панели своя ширина, сначала узкая.
  const place = isActive(pathname, `/w/${slug}/chat`) ? "chat" : "page";
  // В открытом чате о связи говорит сам канал: здесь плашка закрыла бы поле ввода.
  const inChannel = pathname.startsWith(`/w/${slug}/chat/`);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const data = useShellData();
  const closeDrawer = () => setDrawerOpen(false);

  useEffect(() => rememberWorkspace(slug), [slug]);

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

  const tools = useMemo(
    () => ({ openSearch: () => setPaletteOpen(true), unread: data.unread }),
    [data.unread],
  );

  return (
    <ShellContext value={tools}>
      <div className="edge-even flex min-h-dvh" data-connection={connection} data-side={place}>
        <DesktopAlerts />
        <a
          href="#content"
          className="bg-action text-on-action focus:shadow-menu fixed top-3 left-3 z-[70] -translate-y-20 rounded-full px-5 py-2.5 text-sm font-medium focus:translate-y-0"
        >
          К содержимому
        </a>
        <aside
          className="side:w-(--side-width) rail:items-center sticky top-0 z-[31] hidden h-dvh w-[88px] shrink-0 flex-col gap-3 px-4 pt-4 pb-4 lg:flex"
          aria-label="Боковая панель"
        >
          <WorkspaceSwitcher name={workspaceName} variant="sidebar" />
          <CreateMenu projects={data.projects} />
          <div className="rail:-mx-4 rail:px-4 min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto">
            <SidebarBody data={data} expanded={false} />
          </div>
          <div className="glass flex shrink-0 flex-col gap-0.5 rounded-[27px] p-1">
            <SettingsLink />
            <ProfileMenu userName={userName} variant="sidebar" />
          </div>
          <Resizer key={place} panel={place} label="Ширина боковой панели" />
          <RailTip />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="frost sticky top-0 z-20 flex h-14 items-center gap-1 px-2 md:px-4 lg:hidden">
            <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Открыть меню разделов"
                  className="max-md:hidden pointer-coarse:size-11"
                >
                  <MenuIcon className="size-5" aria-hidden="true" />
                </Button>
              </DialogTrigger>
              <DialogContent title="Разделы" size="sm" side="left">
                <div className="-mx-3 flex flex-col gap-3 pb-6">
                  <WorkspaceSwitcher name={workspaceName} variant="drawer" />
                  <SidebarBody data={data} expanded onNavigate={closeDrawer} />
                  <SettingsLink expanded onNavigate={closeDrawer} />
                </div>
              </DialogContent>
            </Dialog>
            <div className="flex min-w-0 flex-1">
              <WorkspaceSwitcher name={workspaceName} variant="header" />
            </div>
            <SearchButton />
            <InboxLink />
            <CreateMenu projects={data.projects} light />
            <ProfileMenu userName={userName} />
          </header>

          <main
            id="content"
            tabIndex={-1}
            className="flex flex-1 flex-col px-3 pt-3 pb-24 outline-none md:px-4 md:pb-4 lg:pt-4 lg:pr-1.5 lg:pl-0"
          >
            <div className="not-has-data-bare:glass flex min-w-0 flex-1 flex-col not-has-data-bare:rounded-[var(--radius-panel)] not-has-data-bare:p-4 md:not-has-data-bare:p-6">
              {children}
            </div>
          </main>
        </div>

        <p
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4 md:bottom-6"
        >
          {connection === "offline" && !inChannel ? (
            <span className="bg-action text-on-action shadow-menu animate-slide-up flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium">
              <WifiOff className="size-4" aria-hidden="true" />
              Нет связи. Обновим всё, когда она вернётся
            </span>
          ) : null}
        </p>
        <SearchPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        <MobileNav unreadChats={data.unreadChats} onMore={() => setDrawerOpen(true)} />
      </div>
    </ShellContext>
  );
}
