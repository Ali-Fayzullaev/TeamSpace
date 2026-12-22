/** Последнее открытое пространство. В cookie только адрес: доступ проверяется при переходе. */
export const LAST_WORKSPACE_COOKIE = "ts-last-workspace";

type Candidate = { slug: string; archived: boolean };

/** Последнее открытое, если оно ещё доступно; иначе первое действующее; иначе первое любое. */
export function pickWorkspace(items: Candidate[], last: string | undefined): string | null {
  const target =
    items.find((item) => item.slug === last) ?? items.find((item) => !item.archived) ?? items[0];
  return target?.slug ?? null;
}

/** Запоминает пространство на год; без адреса — забывает, например при выходе. */
export function rememberWorkspace(slug: string | null) {
  const age = slug ? 365 * 24 * 60 * 60 : 0;
  document.cookie = `${LAST_WORKSPACE_COOKIE}=${slug ?? ""}; path=/; max-age=${age}; samesite=lax`;
}
