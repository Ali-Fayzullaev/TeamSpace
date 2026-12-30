"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "@/components/ui/icons";
import { useState, type ReactNode } from "react";
import { cn } from "./cn";

export const Dialog = RadixDialog.Root;
export const DialogTrigger = RadixDialog.Trigger;
export const DialogClose = RadixDialog.Close;

/** Окно с собственной кнопкой или под управлением родителя, например пункта меню. */
export type DialogControl = {
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function useDialogOpen({ open, onOpenChange }: DialogControl) {
  const [own, setOwn] = useState(false);
  return [open ?? own, onOpenChange ?? setOwn] as const;
}

/** Окно с полями сразу готово к вводу. На телефоне фокус вызвал бы клавиатуру поверх окна. */
function focusFirstField(event: Event) {
  if (window.matchMedia("(pointer: coarse)").matches) return;
  const content = event.currentTarget as HTMLElement;
  if (content.contains(document.activeElement)) return;
  const field = content.querySelector<HTMLElement>(
    "input:not([type=hidden]):enabled, textarea:enabled, select:enabled",
  );
  if (!field) return;
  event.preventDefault();
  field.focus();
}

export function DialogContent({
  title,
  description,
  children,
  footer,
  className,
  size = "md",
  side = "center",
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  size?: "sm" | "md";
  side?: "center" | "left";
}) {
  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="bg-overlay animate-fade-in fixed inset-0 z-40" />
      <RadixDialog.Content
        onOpenAutoFocus={focusFirstField}
        className={cn(
          "frost border-glass-line text-text shadow-menu fixed z-50 flex flex-col focus:outline-none",
          side === "left"
            ? "animate-slide-in-left inset-y-0 left-0 w-[288px] max-w-[85vw] border-r"
            : [
                "animate-slide-up inset-x-3 bottom-3 max-h-[88dvh] rounded-[var(--radius-modal)] border",
                "sm:inset-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2",
                size === "sm" ? "sm:max-w-[400px]" : "sm:max-w-[520px]",
              ],
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-5">
          <div className="min-w-0">
            <RadixDialog.Title className="text-xl leading-7 font-semibold tracking-[-0.01em]">
              {title}
            </RadixDialog.Title>
            {description ? (
              <RadixDialog.Description className="text-muted mt-1 text-sm">
                {description}
              </RadixDialog.Description>
            ) : null}
          </div>
          <RadixDialog.Close
            aria-label="Закрыть"
            className="text-muted hover:bg-surface-muted hover:text-text -mt-1 -mr-2 grid size-10 shrink-0 place-items-center rounded-full pointer-coarse:size-11"
          >
            <X className="size-5" aria-hidden="true" />
          </RadixDialog.Close>
        </div>
        {children ? <div className="overflow-y-auto px-6 py-4">{children}</div> : null}
        {footer ? (
          <div className="border-border flex flex-col-reverse gap-2 border-t px-6 py-4 sm:flex-row sm:justify-end">
            {footer}
          </div>
        ) : (
          <div className="pb-5" />
        )}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
