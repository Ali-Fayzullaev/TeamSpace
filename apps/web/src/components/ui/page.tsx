import type { ReactNode } from "react";
import { RoomPicture, type RoomCorner } from "@/components/brand/room-picture";
import { ShellTools } from "@/components/shell/shell-tools";
import { cn } from "./cn";

/** Верх экрана: крупное название, короткая строка рядом, справа поиск, уведомления и действие. */
export function PageHeader({
  title,
  description,
  actions,
  wideActions = false,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Действие нужно только на широком экране: в шапке телефона уже есть «Создать». */
  wideActions?: boolean;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 lg:min-h-11">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.03em]">{title}</h1>
        {description ? <p className="text-muted text-sm">{description}</p> : null}
      </div>
      <div
        className={cn(
          "flex flex-wrap items-center gap-2.5",
          (wideActions || !actions) && "max-lg:hidden",
        )}
      >
        <ShellTools />
        {actions}
      </div>
    </header>
  );
}

/** Переключатель видов: дорожка и приподнятая выбранная вкладка. На телефоне прокручивается. */
export function TabBar({
  label,
  as: Tag = "nav",
  className,
  children,
}: {
  label: string;
  as?: "nav" | "div";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag
      aria-label={label}
      role={Tag === "div" ? "group" : undefined}
      className={cn(
        "glass flex w-fit max-w-full shrink-0 [scrollbar-width:none] gap-0.5 overflow-x-auto rounded-full p-1 max-sm:[&_svg]:hidden",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export const tabClass = (active: boolean) =>
  cn(
    "flex h-8 shrink-0 items-center gap-2 rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 pointer-coarse:h-11 pointer-coarse:text-sm",
    "focus-visible:outline-offset-[-2px]",
    active ? "bg-raised text-text shadow-raised" : "text-muted hover:text-text",
  );

/** Пустое состояние: что здесь появится и с чего начать. */
export function EmptyState({
  panel = false,
  picture,
  title,
  children,
  action,
}: {
  /** На экране, который сам раскладывает панели, пустому состоянию нужна своя. */
  panel?: boolean;
  /** Уголок той же комнаты, что на главной. */
  picture: RoomCorner;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-5 px-6 pt-6 pb-12 text-center md:pt-12",
        panel && "glass flex-1 justify-center rounded-[var(--radius-panel)]",
      )}
    >
      <RoomPicture name={picture} />
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl leading-7 font-semibold tracking-[-0.01em]">{title}</h2>
        {children ? <p className="text-muted mx-auto max-w-[420px] text-sm">{children}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Стеклянная панель экрана. Внутри лежат почти белые карточки, другого стекла в ней нет. */
export const PANEL = "glass flex min-w-0 flex-col rounded-[var(--radius-panel)] p-4 md:p-5";

/** Заголовок блока внутри страницы. */
export const SECTION_TITLE =
  "flex items-center gap-2 text-[15px] leading-6 font-semibold tracking-[-0.01em]";
