import type { HTMLAttributes } from "react";
import { cn } from "./cn";

/** Заготовка загрузки. Повторяет геометрию будущего содержимого. */
export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse-soft bg-surface-muted rounded-md", className)}
      {...rest}
    />
  );
}
