import type { TaskStatus } from "@teamspace/contracts";

/** Цвет отметки статуса. Один и тот же в чате, в задаче, в списках и в сцене на главной. */
export const STATUS_MARK: Record<TaskStatus, string> = {
  todo: "bg-raised text-text shadow-[0_0_0_1px_var(--color-border-strong),0_2px_0_var(--color-border-strong)]",
  in_progress: "bg-mustard text-ink shadow-[0_2px_0_#b97f0a]",
  review: "bg-board text-white shadow-[0_2px_0_#1b3285]",
  done: "bg-done text-white shadow-[0_2px_0_#0e5836]",
};
