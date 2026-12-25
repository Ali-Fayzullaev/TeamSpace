"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;

export function MenuContent({
  children,
  align = "end",
  label,
  onCloseAutoFocus,
}: {
  children: ReactNode;
  align?: "start" | "center" | "end";
  label: string;
  /** Нужен, если пункт меню сам переводит фокус: по умолчанию он вернётся на кнопку. */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        aria-label={label}
        align={align}
        sideOffset={6}
        collisionPadding={12}
        onCloseAutoFocus={onCloseAutoFocus}
        className="border-border bg-surface shadow-menu animate-fade-in z-50 min-w-[200px] rounded-[var(--radius-card)] border p-1.5"
      >
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

export function MenuItem({
  children,
  icon,
  shortcut,
  danger = false,
  selected = false,
  onSelect,
  disabled,
}: {
  children: ReactNode;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  /** Текущий выбор: отмечен галочкой. */
  selected?: boolean;
  onSelect?: () => void;
  disabled?: boolean;
}) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "flex cursor-default items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none select-none pointer-coarse:min-h-11",
        "data-[highlighted]:bg-surface-muted data-disabled:opacity-50",
        danger ? "text-danger" : "text-text",
      )}
    >
      <span className="text-muted grid size-4 place-items-center" aria-hidden="true">
        {icon}
      </span>
      <span className="flex-1">{children}</span>
      {selected ? (
        <>
          <Check className="text-primary size-4" aria-hidden="true" />
          <span className="sr-only">(выбрано)</span>
        </>
      ) : null}
      {shortcut ? <kbd className="text-muted tabular text-xs">{shortcut}</kbd> : null}
    </DropdownMenu.Item>
  );
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="bg-border my-1 h-px" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="text-muted px-2.5 pt-2 pb-1 text-xs font-medium">{children}</div>;
}
