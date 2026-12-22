import { ChannelRoute } from "@/components/chat/channel-view";
import { channelExists } from "@/lib/data/chat";
import { getWorkspaceContext } from "@/lib/data/workspace-context";

export const metadata = { title: "Чаты" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ChannelPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; channelId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug, channelId }, { message }] = await Promise.all([params, searchParams]);
  const context = await getWorkspaceContext(slug);
  if (!context) return null;
  if (!UUID.test(channelId) || !(await channelExists(context.workspace.id, channelId))) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div>
          <h2 className="text-xl leading-7 font-semibold">Материал недоступен</h2>
          <p className="text-muted mt-2 text-sm">Такого канала нет в этом пространстве.</p>
        </div>
      </div>
    );
  }
  const target = typeof message === "string" && UUID.test(message) ? message : null;
  return <ChannelRoute channelId={channelId} target={target} />;
}
