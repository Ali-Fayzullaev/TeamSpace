import { SEARCH_LIMITS, SEARCH_TYPES } from "@teamspace/contracts";
import { SearchPage } from "@/components/search/search-page";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listChannels } from "@/lib/data/chat";
import { listProjectOptions } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";

export const metadata = { title: "Поиск" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;
  const text = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");
  const id = (value: string | string[] | undefined) =>
    UUID.test(text(value)) ? text(value) : null;
  const channel = id(search.channel);
  const [projects, channels] = await Promise.all([
    listProjectOptions(context.workspace.id),
    channel ? listChannels(context.workspace.id) : [],
  ]);
  const chat = channels.find((item) => item.id === channel);
  const filters = {
    type: SEARCH_TYPES.find((type) => type === search.type) ?? null,
    project: id(search.project),
    author: id(search.author),
    channel,
  };
  const query = text(search.q).slice(0, SEARCH_LIMITS.queryMax);
  return (
    <SearchPage
      // Новая ссылка на поиск открывает своё состояние, а не прежнее.
      key={JSON.stringify([query, filters])}
      query={query}
      filters={filters}
      projects={projects}
      channel={chat ? { name: chat.name, direct: chat.kind === "direct" } : null}
    />
  );
}
