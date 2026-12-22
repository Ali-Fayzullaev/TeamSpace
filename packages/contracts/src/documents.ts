import { z } from "zod";

export const DOCUMENT_LIMITS = {
  titleMax: 160,
  levels: 3,
  versions: 50,
  autosaveMs: 800,
} as const;

export const documentTitleSchema = z
  .string()
  .trim()
  .min(1, "Введите название")
  .max(DOCUMENT_LIMITS.titleMax, `Не больше ${DOCUMENT_LIMITS.titleMax} символов`);
