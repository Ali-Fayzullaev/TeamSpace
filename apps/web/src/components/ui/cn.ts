import { clsx, type ClassValue } from "clsx";

/** Объединяет классы, отбрасывая пустые и ложные значения. */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
