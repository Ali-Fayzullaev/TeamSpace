import type { ReactNode } from "react";
import { RoomPicture, type RoomCorner } from "@/components/brand/room-picture";
import { cn } from "./cn";

/** Заголовок раздела: название, пояснение и главное действие справа. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-3 sm:gap-x-6">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.025em]">{title}</h1>
        {description ? <p className="text-muted text-sm">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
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
        "bg-surface-muted flex w-fit max-w-full shrink-0 [scrollbar-width:none] gap-0.5 overflow-x-auto rounded-[var(--radius-control)] p-1 max-sm:[&_svg]:hidden",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export const tabClass = (active: boolean) =>
  cn(
    "flex h-8 shrink-0 items-center gap-2 rounded-[7px] px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 pointer-coarse:h-11 pointer-coarse:text-sm",
    "focus-visible:outline-offset-[-2px]",
    active ? "bg-raised text-text shadow-raised" : "text-muted hover:text-text",
  );

/** Пустое состояние: что здесь появится и с чего начать. */
export function EmptyState({
  picture,
  title,
  children,
  action,
}: {
  /** Уголок той же комнаты, что на главной. */
  picture: RoomCorner;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-5 px-6 pt-6 pb-12 text-center md:pt-12">
      <RoomPicture name={picture} />
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl leading-7 font-semibold tracking-[-0.01em]">{title}</h2>
        {children ? <p className="text-muted mx-auto max-w-[420px] text-sm">{children}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Заголовок блока внутри страницы. */
export const SECTION_TITLE = "flex items-center gap-2 text-[15px] leading-6 font-semibold";
