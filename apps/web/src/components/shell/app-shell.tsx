"use client";

import { Bell, Menu as MenuIcon, MoreHorizontal, WifiOff } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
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
import {
  SearchButton,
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
    "flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium";
  return (
    <nav
      aria-label="Основная навигация"
      className="border-border bg-background fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] md:hidden"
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
                className={cn(tab, active ? "text-primary" : "text-muted")}
              >
                <span className="relative">
                  <item.icon
                    className="size-[22px]"
                    aria-hidden="true"
                    strokeWidth={active ? 2 : 1.75}
                  />
                  {item.key === "chat" && unreadChats > 0 ? (
                    <span
                      aria-hidden="true"
                      className="bg-primary text-on-primary ring-background tabular absolute -top-1.5 left-3 min-w-[18px] rounded-full px-1 text-center text-[10px] leading-[18px] font-semibold ring-2"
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
            <MoreHorizontal className="size-[22px]" aria-hidden="true" strokeWidth={1.75} />
            Ещё
          </button>
        </li>
      </ul>
    </nav>
  );
}

/**
 * Каркас: навигация на тихом фоне, рабочее поле — светлый лист рядом с ней. Своей шапки у широкого
 * экрана нет: поиск, создание и профиль собраны в панели, а вся высота отдана содержимому.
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
  const openPalette = () => setPaletteOpen(true);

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

  return (
    <div
      className="bg-background text-text flex min-h-dvh"
      data-connection={connection}
      data-side={place}
    >
      <DesktopAlerts />
      <a
        href="#content"
        className="bg-surface focus:shadow-menu text-primary fixed top-3 left-3 z-[70] -translate-y-20 rounded-[var(--radius-control)] px-4 py-2.5 text-sm font-medium focus:translate-y-0"
      >
        К содержимому
      </a>
      <aside
        className="bg-background rail:px-1.5 side:w-(--side-width) sticky top-0 z-[31] hidden h-dvh w-[88px] shrink-0 flex-col px-3 pt-3 pb-2 lg:flex"
        aria-label="Боковая панель"
      >
        <div className="flex items-center gap-1">
          <div className="rail:justify-center flex min-w-0 flex-1">
            <WorkspaceSwitcher name={workspaceName} variant="sidebar" />
          </div>
          <SettingsLink className="rail:hidden" />
        </div>
        <div className="rail:flex-col mt-2 flex items-center gap-2">
          <SearchButton variant="sidebar" onClick={openPalette} />
          <CreateMenu projects={data.projects} />
        </div>
        <div className="-mx-2 mt-3 flex-1 [scrollbar-width:thin] overflow-y-auto px-2 py-1 pb-4">
          <SidebarBody data={data} expanded={false} />
        </div>
        <SettingsLink className="side:hidden mx-auto mb-1" />
        <ProfileMenu userName={userName} variant="sidebar" />
        <Resizer key={place} panel={place} label="Ширина боковой панели" />
      </aside>

      <div className="bg-surface has-data-desk:bg-field flex min-w-0 flex-1 flex-col lg:my-2 lg:mr-2">
        {/* Рамка листа неподвижна, содержимое прокручивается под ней вместе со страницей. */}
        <div
          aria-hidden="true"
          className="border-border side:left-(--side-width) pointer-events-none fixed inset-y-2 right-2 left-[88px] z-30 rounded-[var(--radius-card)] border shadow-[0_0_0_10px_var(--ts-background)] max-lg:hidden"
        />
        <header className="border-border bg-background sticky top-0 z-20 flex h-14 items-center gap-1 border-b px-2 md:px-4 lg:hidden">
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
              <div className="-mx-3 pb-6">
                <div className="mb-3 flex items-center gap-1">
                  <div className="min-w-0 flex-1">
                    <WorkspaceSwitcher name={workspaceName} variant="drawer" />
                  </div>
                  <SettingsLink onNavigate={closeDrawer} />
                </div>
                <SidebarBody data={data} expanded onNavigate={closeDrawer} />
              </div>
            </DialogContent>
          </Dialog>
          <div className="flex min-w-0 flex-1">
            <WorkspaceSwitcher name={workspaceName} variant="header" />
          </div>
          <SearchButton variant="icon" onClick={openPalette} />
          <Link
            href={`/w/${slug}/inbox`}
            aria-label={
              data.unread > 0
                ? `Уведомления, ${data.unread} непрочитанных`
                : "Уведомления, новых нет"
            }
            className="text-muted hover:bg-surface-muted hover:text-text relative grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] pointer-coarse:size-11"
          >
            <Bell className="size-5" aria-hidden="true" strokeWidth={1.75} />
            {data.unread > 0 ? (
              <span
                aria-hidden="true"
                className="bg-primary ring-background absolute top-2 right-2 size-2 rounded-full ring-2"
              />
            ) : null}
          </Link>
          <CreateMenu projects={data.projects} light />
          <ProfileMenu userName={userName} />
        </header>

        <main
          id="content"
          tabIndex={-1}
          className="flex-1 px-4 pt-5 pb-24 outline-none md:px-8 md:pt-6 md:pb-10"
        >
          {children}
        </main>
      </div>

      <p
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4 md:bottom-6"
      >
        {connection === "offline" && !inChannel ? (
          <span className="bg-text text-surface shadow-menu animate-slide-up flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium">
            <WifiOff className="size-4" aria-hidden="true" />
            Нет связи. Обновим всё, когда она вернётся
          </span>
        ) : null}
      </p>
      <SearchPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <MobileNav unreadChats={data.unreadChats} onMore={() => setDrawerOpen(true)} />
    </div>
  );
}
