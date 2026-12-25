import type { ProjectColor, TaskPriority, TaskStatus } from "@teamspace/contracts";

export type MyTask = {
  id: string;
  number: number;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  revision: number;
  project: { key: string; name: string; color: ProjectColor };
};

export const TASK_GROUPS = ["overdue", "today", "later", "none", "done"] as const;
export type TaskGroup = (typeof TASK_GROUPS)[number];

export const TASK_GROUP_LABELS: Record<TaskGroup, string> = {
  overdue: "Просрочено",
  today: "Сегодня",
  later: "Позже",
  none: "Без срока",
  done: "Завершённые",
};

/** «Сегодня» — дата в зоне пространства: в ней заданы сроки. Зона профиля на группу не влияет. */
export function groupOf(task: Pick<MyTask, "status" | "due_date">, today: string): TaskGroup {
  if (task.status === "done") return "done";
  if (!task.due_date) return "none";
  if (task.due_date < today) return "overdue";
  return task.due_date === today ? "today" : "later";
}

export function groupTasks(tasks: readonly MyTask[], today: string): Record<TaskGroup, MyTask[]> {
  const groups: Record<TaskGroup, MyTask[]> = {
    overdue: [],
    today: [],
    later: [],
    none: [],
    done: [],
  };
  for (const task of tasks) groups[groupOf(task, today)].push(task);
  return groups;
}

const WEIGHT: Record<TaskPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

/** Ближайшее действие: раньше срок, затем выше приоритет. Задача на проверке ждёт другого человека. */
export function nextTask(tasks: readonly MyTask[]): MyTask | null {
  const open = tasks.filter((task) => task.status === "todo" || task.status === "in_progress");
  return (
    open.sort(
      (a, b) =>
        (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
        WEIGHT[a.priority] - WEIGHT[b.priority] ||
        a.number - b.number,
    )[0] ?? null
  );
}

/** Задачи со сроком по дням, от ближайшего. Порядок внутри дня сохраняется. */
export function groupByDay(tasks: readonly MyTask[]): [day: string, tasks: MyTask[]][] {
  const days = new Map<string, MyTask[]>();
  for (const task of tasks) {
    if (task.due_date) days.set(task.due_date, [...(days.get(task.due_date) ?? []), task]);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

/** Приветствие по часам человека, а не команды. */
export function greeting(timezone: string, now = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", timeZone: timezone }).format(now),
  );
  if (hour < 5) return "Доброй ночи";
  if (hour < 12) return "Доброе утро";
  return hour < 18 ? "Добрый день" : "Добрый вечер";
}
