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
  "TOO_LARGE",
  "UNSUPPORTED_TYPE",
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

const CONFLICT_DETAILS: Record<string, string> = {
  slug_taken: "Адрес пространства уже занят. Выберите другой.",
  key_taken: "Проект с таким ключом уже есть в пространстве.",
  name_taken: "Метка с таким названием уже есть в проекте.",
  revision: "Данные изменили в другой вкладке. Обновите страницу, чтобы увидеть актуальную версию.",
  idempotency_payload: "Повтор команды с другими данными. Отправьте форму заново.",
};

const INPUT_DETAILS: Record<string, string> = {
  body: "Сообщение: от 1 до 8000 символов.",
  reason: "Укажите причину: от 3 до 500 символов.",
  uploads: "Файл больше недоступен. Прикрепите его ещё раз.",
  uploads_limit: "К сообщению можно приложить не больше 5 файлов.",
  content: "В документе есть неподдерживаемое содержимое.",
  content_size: "Документ слишком большой. Разделите его на несколько страниц.",
  document_link: "Разрешены только ссылки http, https и mailto.",
  document_image: "Изображение больше недоступно. Удалите его и вставьте заново.",
  document_depth: "Вложенность страниц — не больше трёх уровней.",
  document_cycle: "Страницу нельзя перенести внутрь неё самой.",
  document_parent_archived: "Сначала восстановите родительскую страницу.",
  task_files_limit: "К задаче можно приложить не больше 20 файлов.",
  file_name: "Переименуйте файл и попробуйте ещё раз.",
  timezone: "Укажите часовой пояс в формате «Europe/Moscow».",
  key: "Ключ: 2–8 заглавных латинских букв или цифр, начинается с буквы.",
  key_immutable: "Ключ проекта нельзя изменить после создания.",
  lead: "Ответственный должен состоять в пространстве.",
  assignee: "Исполнитель должен состоять в пространстве.",
  labels_limit: "На задаче может быть не больше 10 меток.",
  label: "Эта метка не принадлежит проекту задачи.",
  limit: "В чек-листе может быть не больше 50 пунктов.",
  title: "Проверьте название: от 1 до 160 символов.",
};

const FILE_DETAILS: Record<string, string> = {
  file_size: "Файл больше 10 МБ.",
  file_pixels: "Изображение больше 16 мегапикселей.",
  file_type: "Можно прикрепить PNG, JPEG, WebP или PDF.",
  file_mismatch: "Содержимое файла не соответствует расширению.",
  file_damaged: "Файл повреждён.",
  image_only: "Подходит только изображение PNG, JPEG или WebP.",
  avatar_size: "Фото больше 2 МБ.",
};

/** Текст для пользователя по коду приложения. */
export function describeAppError(error: AppError): string {
  switch (error.code) {
    case "INVALID_INPUT":
      return (error.detail && INPUT_DETAILS[error.detail]) || "Проверьте заполненные поля.";
    case "SESSION_EXPIRED":
      return "Сессия истекла. Войдите снова.";
    case "FORBIDDEN":
      if (error.detail === "archived") return "Материал в архиве: доступно только чтение.";
      if (error.detail === "guest") return "В демо это недоступно.";
      if (error.detail === "guest_limit") return "В демо больше записей не поместится.";
      if (error.detail === "peer_left") return "Собеседник больше не состоит в пространстве.";
      return "У вас нет прав на это действие.";
    case "NOT_FOUND":
      return "Материал недоступен.";
    case "CONFLICT":
      return (
        (error.detail && CONFLICT_DETAILS[error.detail]) ||
        "Изменение конфликтует с текущими данными. Обновите страницу."
      );
    case "RATE_LIMITED":
      return "Слишком много запросов. Попробуйте через минуту.";
    case "INVITE_INVALID":
      return "Ссылка недействительна: она отозвана, истекла или уже использована.";
    case "TOO_LARGE":
    case "UNSUPPORTED_TYPE":
      return (error.detail && FILE_DETAILS[error.detail]) || "Этот файл нельзя прикрепить.";
    case "TEMPORARY_FAILURE":
      return "Сервис временно недоступен. Попробуйте ещё раз.";
  }
}

export * from "./tasks";
export * from "./chat";
export * from "./documents";
export * from "./personal";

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
