import type { TaskStatus } from "@teamspace/contracts";

type Orderable = { id: string; status: TaskStatus; position: number };

/** Задачи колонки в порядке позиций. */
export function columnOf<T extends Orderable>(tasks: T[], status: TaskStatus): T[] {
  return tasks.filter((task) => task.status === status).sort((a, b) => a.position - b.position);
}

/**
 * Локально ставит карточку перед `beforeId` (null — в конец колонки).
 * Повторяет правило RPC move_task, чтобы карточка не прыгала после ответа сервера.
 */
export function moveLocally<T extends Orderable>(
  tasks: T[],
  taskId: string,
  status: TaskStatus,
  beforeId: string | null,
): T[] {
  const column = columnOf(tasks, status).filter((task) => task.id !== taskId);
  const index = beforeId ? column.findIndex((task) => task.id === beforeId) : -1;
  const next = index >= 0 ? column[index] : undefined;
  const previous = index >= 0 ? column[index - 1] : column.at(-1);
  const position =
    next && previous
      ? (next.position + previous.position) / 2
      : next
        ? next.position - 1000
        : (previous?.position ?? 0) + 1000;
  return tasks.map((task) => (task.id === taskId ? { ...task, status, position } : task));
}

/**
 * Сдвиг внутри колонки на одну позицию.
 * Возвращает соседа, перед которым встанет карточка, либо undefined, если двигать некуда.
 */
export function stepTarget<T extends Orderable>(
  column: T[],
  taskId: string,
  direction: "up" | "down",
): string | null | undefined {
  const index = column.findIndex((task) => task.id === taskId);
  if (index < 0) return undefined;
  if (direction === "up") return column[index - 1]?.id;
  if (index >= column.length - 1) return undefined;
  return column[index + 2]?.id ?? null;
}
