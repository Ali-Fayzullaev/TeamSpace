/**
 * Генератор типов Supabase не отмечает параметры функций, принимающие NULL.
 * Функция явно помечает места, где RPC ожидает «значение или NULL».
 */
export function nullable<T>(value: T | null): T {
  return value as T;
}
