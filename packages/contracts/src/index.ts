export type { Database, Json } from "./database.types";

/** Роли участников пространства (раздел 2 ТЗ). */
export const WORKSPACE_ROLES = ["owner", "admin", "member", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const WORKSPACE_ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: "Владелец",
  admin: "Администратор",
  member: "Участник",
  viewer: "Наблюдатель",
};

/** Роли, которые можно выдать по приглашению (раздел 5.1 ТЗ). */
export const INVITABLE_ROLES = ["member", "viewer"] as const satisfies readonly WorkspaceRole[];

/** Коды приложения (раздел 9.1 ТЗ). Ошибки PostgreSQL нормализуются к этим кодам. */
export const APP_ERROR_CODES = [
  "INVALID_INPUT",
  "SESSION_EXPIRED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "INVITE_INVALID",
  "TEMPORARY_FAILURE",
] as const;
export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

export type AppError = {
  code: AppErrorCode;
  /** Уточнение из поля detail ошибки PostgreSQL, например имя поля. */
  detail: string | null;
};

const KNOWN = new Set<string>(APP_ERROR_CODES);

/**
 * Приводит ошибку PostgREST / supabase-js к коду приложения.
 * Не возвращает SQL и трассировку пользователю.
 */
export function normalizeDbError(
  error: { message?: string; details?: string | null; code?: string } | null,
): AppError {
  const message = (error?.message ?? "").trim();
  if (KNOWN.has(message)) {
    return { code: message as AppErrorCode, detail: error?.details ?? null };
  }
  if (error?.code === "42501") {
    return { code: "FORBIDDEN", detail: null };
  }
  return { code: "TEMPORARY_FAILURE", detail: null };
}

/** Текст для пользователя по коду приложения. */
export function describeAppError(error: AppError): string {
  switch (error.code) {
    case "INVALID_INPUT":
      return "Проверьте заполненные поля.";
    case "SESSION_EXPIRED":
      return "Сессия истекла. Войдите снова.";
    case "FORBIDDEN":
      return "У вас нет прав на это действие.";
    case "NOT_FOUND":
      return "Материал недоступен.";
    case "CONFLICT":
      return error.detail === "slug_taken"
        ? "Адрес пространства уже занят. Выберите другой."
        : "Изменение конфликтует с текущими данными. Обновите страницу.";
    case "RATE_LIMITED":
      return "Слишком много запросов. Попробуйте через минуту.";
    case "INVITE_INVALID":
      return "Ссылка недействительна: она отозвана, истекла или уже использована.";
    case "TEMPORARY_FAILURE":
      return "Сервис временно недоступен. Попробуйте ещё раз.";
  }
}

export {
  createWorkspaceSchema,
  displayNameSchema,
  emailSchema,
  inviteRoleSchema,
  loginSchema,
  passwordSchema,
  registerSchema,
  timezoneSchema,
  workspaceNameSchema,
  workspaceSlugSchema,
} from "./schemas";
