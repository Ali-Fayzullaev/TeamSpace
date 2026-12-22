/**
 * Временный справочник демо-пространств для этапа 1.
 * Заменяется загрузкой из базы данных на этапе 2 (раздел 5.1 ТЗ).
 */
const DEMO_WORKSPACES: Record<string, { name: string }> = {
  "studio-sever": { name: "Студия Север" },
};

export function findDemoWorkspace(slug: string): { slug: string; name: string } | null {
  // Object.hasOwn исключает унаследованные свойства вроде "__proto__".
  const entry = Object.hasOwn(DEMO_WORKSPACES, slug) ? DEMO_WORKSPACES[slug] : undefined;
  return entry ? { slug, name: entry.name } : null;
}
