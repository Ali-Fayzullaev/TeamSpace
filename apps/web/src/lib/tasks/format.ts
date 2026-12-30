import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  addDays,
  type TaskPriority,
  type TaskStatus,
} from "@teamspace/contracts";

/** Дальше полугода без года непонятно, о каком декабре речь. */
const YEAR_MATTERS_DAYS = 180;

/** Календарная дата без часового пояса: «25 дек.», для далёкого срока «25 дек. 2027 г.». */
export function formatDueDate(iso: string, today: string): string {
  const near = Math.abs(Date.parse(iso) - Date.parse(today)) <= YEAR_MATTERS_DAYS * 86_400_000;
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    year: near || iso.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

/** День недели: «Завтра» или «Понедельник». Годится для дат на неделю вперёд. */
export function formatWeekday(iso: string, today: string): string {
  if (iso === addDays(today, 1)) return "Завтра";
  const name = new Intl.DateTimeFormat("ru-RU", { weekday: "long", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** «пн», «вт»: подпись под столбиком. */
export const formatWeekdayShort = (iso: string) =>
  new Intl.DateTimeFormat("ru-RU", { weekday: "short", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

export type DueState = "overdue" | "today" | "later";

/** До конца указанного дня задача не просрочена; завершённая не просрочена никогда. */
export function dueState(iso: string, status: TaskStatus, today: string): DueState {
  if (status === "done") return "later";
  if (iso < today) return "overdue";
  return iso === today ? "today" : "later";
}

export function formatTimestamp(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(iso));
}

type EventLike = { event_type: string; previous_value: unknown; next_value: unknown };

const text = (value: unknown) => (typeof value === "string" ? value : null);
const names = (value: unknown) => (Array.isArray(value) ? value.join(", ") : "");

/** Строка истории без имени автора: оно выводится отдельно. */
export function describeTaskEvent(
  event: EventLike,
  memberName: (id: string) => string,
  today: string,
): string {
  const previous = text(event.previous_value);
  const next = text(event.next_value);
  const change = (label: string, format: (value: string) => string, empty: string) =>
    `${label}: ${previous ? format(previous) : empty} → ${next ? format(next) : empty}`;

  switch (event.event_type) {
    case "created":
      return "Задача создана";
    case "title":
      return `Название: «${previous ?? ""}» → «${next ?? ""}»`;
    case "description":
      return "Описание изменено";
    case "status":
      return change("Статус", (value) => TASK_STATUS_LABELS[value as TaskStatus] ?? value, "—");
    case "priority":
      return change(
        "Приоритет",
        (value) => TASK_PRIORITY_LABELS[value as TaskPriority] ?? value,
        "—",
      );
    case "assignee":
      return change("Исполнитель", memberName, "без исполнителя");
    case "due_date":
      return change("Срок", (value) => formatDueDate(value, today), "без срока");
    case "completed":
      return "Задача завершена";
    case "reopened":
      return "Задача открыта повторно";
    case "labels":
      return `Метки: ${names(event.previous_value) || "нет"} → ${names(event.next_value) || "нет"}`;
    default:
      return "Задача изменена";
  }
}
