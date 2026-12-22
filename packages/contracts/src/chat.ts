import { z } from "zod";

/** Правила чата. Совпадают с ограничениями миграции и обработчика вложений (разделы 5.3 и 8.2 ТЗ). */

export const REACTIONS = ["👍", "❤️", "🎉", "👀", "✅", "😂"] as const;
export type Reaction = (typeof REACTIONS)[number];

export const REACTION_LABELS: Record<Reaction, string> = {
  "👍": "Согласен",
  "❤️": "Нравится",
  "🎉": "Поздравляю",
  "👀": "Смотрю",
  "✅": "Готово",
  "😂": "Смешно",
};

export const CHAT_LIMITS = {
  messageMax: 8000,
  pageSize: 50,
  filesMax: 5,
  fileBytesMax: 10 * 1024 * 1024,
  reasonMin: 3,
  reasonMax: 500,
} as const;

export const FILE_ACCEPT = ".png,.jpg,.jpeg,.webp,.pdf";

export const channelNameSchema = z
  .string()
  .trim()
  .min(1, "Введите название")
  .max(80, "Название — не длиннее 80 символов");

export const hideReasonSchema = z
  .string()
  .trim()
  .min(CHAT_LIMITS.reasonMin, "Укажите причину: от 3 символов")
  .max(CHAT_LIMITS.reasonMax, "Причина — не длиннее 500 символов");
