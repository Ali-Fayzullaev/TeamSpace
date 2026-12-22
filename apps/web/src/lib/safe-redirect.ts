/**
 * Разрешает только внутренние пути после входа (раздел 8.1 ТЗ).
 * Внешние адреса, протокол-относительные ссылки и обратные слэши отбрасываются.
 */
export function safeInternalPath(
  value: string | null | undefined,
  fallback = "/workspaces",
): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  return value;
}
