import type { TaskStatus } from "@teamspace/contracts";

/** Цвет отметки статуса. Один и тот же в чате, в задаче и в списках. */
export const STATUS_MARK: Record<TaskStatus, string> = {
  todo: "bg-white text-ink shadow-raised dark:bg-[#3a3f5c] dark:text-white",
  in_progress: "bg-mustard text-ink",
  review: "bg-[#2a4bc4] text-white dark:bg-[#3a5ad4]",
  done: "bg-done text-white",
};
