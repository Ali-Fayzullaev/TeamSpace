const BASE = "http://internal.invalid";

/**
 * Разрешает только внутренние пути после входа (раздел 8.1 ТЗ).
 * Адрес разбирается тем же способом, что и в браузере: табуляция, обратный слэш или «/./»
 * иначе превращают внешне внутренний путь в чужой домен.
 */
export function safeInternalPath(
  value: string | string[] | null | undefined,
  fallback = "/workspaces",
): string {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;
  let url: URL;
  try {
    url = new URL(value, BASE);
  } catch {
    return fallback;
  }
  if (url.origin !== BASE || url.pathname.startsWith("//")) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
