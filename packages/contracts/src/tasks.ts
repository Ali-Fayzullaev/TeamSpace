import { z } from "zod";

/** Статусы задач первой версии (раздел 5.2 ТЗ). */
export const TASK_STATUSES = ["todo", "in_progress", "review", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "К работе",
  in_progress: "В работе",
  review: "На проверке",
  done: "Готово",
};

export const TASK_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "Низкий",
  normal: "Обычный",
  high: "Высокий",
  urgent: "Срочный",
};

/** Палитра цветов проекта и меток: только значения из списка (проверяются в базе). */
export const PROJECT_COLORS = ["blue", "green", "amber", "rose", "violet", "slate"] as const;
export type ProjectColor = (typeof PROJECT_COLORS)[number];

export const PROJECT_COLOR_LABELS: Record<ProjectColor, string> = {
  blue: "Синий",
  green: "Зелёный",
  amber: "Янтарный",
  rose: "Розовый",
  violet: "Фиолетовый",
  slate: "Серый",
};

export const TASK_LIMITS = {
  titleMax: 160,
  descriptionMax: 20000,
  labelsMax: 10,
  checklistMax: 50,
  checklistTitleMax: 200,
  projectDescriptionMax: 2000,
  labelNameMax: 40,
} as const;

export const projectKeySchema = z
  .string()
  .trim()
  .regex(/^[A-Z][A-Z0-9]{1,7}$/, "Ключ: 2–8 заглавных латинских букв или цифр, начинается с буквы");

export const projectNameSchema = z
  .string()
  .trim()
  .min(1, "Введите название")
  .max(80, "Не больше 80 символов");

export const taskTitleSchema = z
  .string()
  .trim()
  .min(1, "Введите название задачи")
  .max(TASK_LIMITS.titleMax, `Не больше ${TASK_LIMITS.titleMax} символов`);

export const taskDescriptionSchema = z
  .string()
  .max(TASK_LIMITS.descriptionMax, `Не больше ${TASK_LIMITS.descriptionMax} символов`);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const dueDateSchema = z
  .string()
  .refine((value) => value === "" || ISO_DATE.test(value), "Укажите дату в формате ГГГГ-ММ-ДД");

/**
 * Сегодняшняя календарная дата пространства (раздел 5.2 ТЗ: «сегодня» считается
 * в часовом поясе пространства). Возвращает строку YYYY-MM-DD.
 */
export function todayInTimezone(timezone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Прибавляет дни к календарной дате YYYY-MM-DD без учёта часовых поясов. */
export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  return date.toISOString().slice(0, 10);
}
