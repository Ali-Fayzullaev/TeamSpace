"use client";

import Link from "next/link";
import { createContext, useContext } from "react";
import { useLive } from "@/components/live/live-provider";
import { cn } from "@/components/ui/cn";
import { Bell, Search } from "@/components/ui/icons";

/** Поиск и уведомления живут в каркасе, а показывает их верх каждого экрана. */
export const ShellContext = createContext<{ openSearch: () => void; unread: number } | null>(null);

/** Кнопка быстрого поиска: поле на широком экране, значок в узких местах. */
export function SearchButton({ wide = false }: { wide?: boolean }) {
  const shell = useContext(ShellContext);
  return (
    <button
      type="button"
      aria-keyshortcuts="Control+K Meta+K"
      aria-haspopup="dialog"
      title="Поиск, Ctrl K"
      onClick={shell?.openSearch}
      className={cn(
        "text-muted hover:text-text flex shrink-0 items-center gap-2.5 rounded-full text-sm transition-colors duration-150",
        wide
          ? "glass hover:bg-card h-11 w-[232px] pr-2 pl-4 2xl:w-[280px]"
          : "hover:bg-surface-muted size-9 justify-center pointer-coarse:size-11",
      )}
    >
      <Search className={wide ? "size-[18px]" : "size-5"} aria-hidden="true" />
      <span className={cn("flex-1 text-left", !wide && "sr-only")}>Поиск</span>
      {wide ? (
        <kbd
          className="bg-surface-muted rounded-full px-2 font-sans text-xs leading-6 font-medium"
          aria-hidden="true"
        >
          Ctrl K
        </kbd>
      ) : null}
    </button>
  );
}

export function InboxLink({ wide = false }: { wide?: boolean }) {
  const { slug } = useLive();
  const unread = useContext(ShellContext)?.unread ?? 0;
  return (
    <Link
      href={`/w/${slug}/inbox`}
      aria-label={unread > 0 ? `Уведомления, ${unread} непрочитанных` : "Уведомления, новых нет"}
      title="Уведомления"
      className={cn(
        "text-text relative grid shrink-0 place-items-center rounded-full transition-colors duration-150",
        wide
          ? "glass hover:bg-card size-11"
          : "hover:bg-surface-muted size-9 pointer-coarse:size-11",
      )}
    >
      <Bell className="size-5" aria-hidden="true" />
      {unread > 0 ? (
        <span
          aria-hidden="true"
          className={cn(
            "bg-primary text-on-primary tabular absolute min-w-5 rounded-full px-1 text-center text-[11px] leading-5 font-semibold",
            wide ? "-top-1 -right-1" : "top-0 right-0",
          )}
        >
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}

/** Одинаковы на каждом экране. На телефоне и планшете они стоят в шапке. */
export function ShellTools({ compact = false }: { compact?: boolean }) {
  if (!useContext(ShellContext)) return null;
  return (
    <div className="hidden items-center gap-2.5 lg:flex">
      <SearchButton wide={!compact} />
      <InboxLink wide={!compact} />
    </div>
  );
}
