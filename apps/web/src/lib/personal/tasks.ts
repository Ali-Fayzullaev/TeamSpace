import {
  addDays,
  type ProjectColor,
  type TaskPriority,
  type TaskStatus,
} from "@teamspace/contracts";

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
  return (
    tasks
      .filter((task) => task.status === "todo" || task.status === "in_progress")
      .sort(byUrgency)[0] ?? null
  );
}

const byUrgency = (a: MyTask, b: MyTask) =>
  (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
  WEIGHT[a.priority] - WEIGHT[b.priority] ||
  a.number - b.number;

/** «Сначала это»: просроченные и сегодняшние. Если таких нет, одна ближайшая из остальных. */
export function firstTasks(tasks: readonly MyTask[], today: string): MyTask[] {
  const now = tasks
    .filter((task) => task.status !== "done" && task.due_date && task.due_date <= today)
    .sort(byUrgency);
  if (now.length > 0) return now;
  const next = nextTask(tasks);
  return next ? [next] : [];
}

/** Задачи со сроком по дням, от ближайшего. Порядок внутри дня сохраняется. */
export function groupByDay(tasks: readonly MyTask[]): [day: string, tasks: MyTask[]][] {
  const days = new Map<string, MyTask[]>();
  for (const task of tasks) {
    if (task.due_date) days.set(task.due_date, [...(days.get(task.due_date) ?? []), task]);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

/** Сколько открытых задач приходится на каждый из ближайших дней, начиная с сегодняшнего. */
export function weekLoad(
  tasks: readonly MyTask[],
  today: string,
  length = 7,
): { day: string; tasks: MyTask[] }[] {
  return Array.from({ length }, (_, shift) => {
    const day = addDays(today, shift);
    return {
      day,
      tasks: tasks.filter((task) => task.status !== "done" && task.due_date === day),
    };
  });
}

/** Столбики говорят что-то, только если сроки есть хотя бы в трёх днях. Иначе понятнее список. */
export const hasWeekShape = (days: readonly { tasks: readonly MyTask[] }[]) =>
  days.filter((item) => item.tasks.length > 0).length >= 3;

/** Мои открытые задачи после этой недели и без срока. */
export function laterTasks(tasks: readonly MyTask[], today: string, length = 7): MyTask[] {
  const end = addDays(today, length);
  return tasks
    .filter((task) => task.status !== "done" && (!task.due_date || task.due_date >= end))
    .sort(byUrgency);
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
