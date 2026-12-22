import { z } from "zod";

/** Общие правила ввода. Совпадают с ограничениями в миграциях (раздел 7 ТЗ). */

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Введите email")
  .max(254, "Email слишком длинный")
  .pipe(z.email("Укажите корректный email"));

export const passwordSchema = z
  .string()
  .min(8, "Пароль — не короче 8 символов")
  .max(72, "Пароль — не длиннее 72 символов");

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Введите имя")
  .max(80, "Имя — не длиннее 80 символов");

function isTimezone(value: string) {
  try {
    new Intl.DateTimeFormat("ru-RU", { timeZone: value });
    // Смещения вида «+03:00» Intl принимает, но зоной IANA они не являются.
    return /^[A-Za-z]/.test(value);
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .min(1, "Выберите часовой пояс")
  .max(64, "Проверьте часовой пояс")
  .refine(isTimezone, "Укажите зону в формате «Europe/Moscow»");

export const workspaceNameSchema = z
  .string()
  .trim()
  .min(1, "Введите название")
  .max(80, "Название — не длиннее 80 символов");

export const workspaceSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,47}$/, "Только латиница, цифры и дефисы, от 2 до 48 символов");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Введите пароль"),
});

export const registerSchema = z.object({
  displayName: displayNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const createWorkspaceSchema = z.object({
  name: workspaceNameSchema,
  slug: workspaceSlugSchema,
  timezone: timezoneSchema,
});

export const inviteRoleSchema = z.enum(["member", "viewer"]);
