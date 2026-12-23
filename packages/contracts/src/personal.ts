export const NOTIFICATION_KINDS = [
  "assignment",
  "mention",
  "reply",
  "direct",
  "due",
  "unassigned",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Типы, которые человек может отключить. */
export const NOTIFICATION_SETTINGS = [
  {
    kind: "assignment",
    label: "Назначение задачи",
    hint: "Когда вас назначают исполнителем",
  },
  {
    kind: "direct",
    label: "Личное сообщение",
    hint: "Одна запись на переписку, пока вы её не прочитали",
  },
  { kind: "mention", label: "Упоминание", hint: "Когда вас упоминают в сообщении" },
  { kind: "reply", label: "Ответ", hint: "Когда отвечают на ваше сообщение или в вашей ветке" },
  {
    kind: "due",
    label: "Срок задачи",
    hint: "В день срока после 09:00 по времени пространства",
  },
] as const satisfies readonly { kind: NotificationKind; label: string; hint: string }[];

export const SEARCH_TYPES = ["task", "message", "document"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];
export const SEARCH_TYPE_LABELS: Record<SearchType, string> = {
  task: "Задачи",
  message: "Сообщения",
  document: "Документы",
};
export const SEARCH_LIMITS = { minLength: 2, debounceMs: 250, page: 25, queryMax: 200 } as const;
export const AVATAR_BYTES_MAX = 2 * 1024 * 1024;
