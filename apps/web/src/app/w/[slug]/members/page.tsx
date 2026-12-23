import { MembersPanel } from "@/components/workspace/members-panel";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { getWorkspaceContext } from "@/lib/data/workspace-context";

export const metadata = { title: "Участники" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

type Params = Promise<{ slug: string }>;

export default async function MembersPage({ params }: { params: Params }) {
  const { slug } = await params;
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;

  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6">
      <MembersPanel
        workspaceId={context.workspace.id}
        myRole={context.role}
        guest={context.guest}
        myUserId={context.userId}
        archived={context.workspace.archived}
      />
    </div>
  );
}
