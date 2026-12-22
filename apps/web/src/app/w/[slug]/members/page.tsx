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
      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Участники</h1>
        <p className="text-muted text-sm">
          Состав пространства «{context.workspace.name}» и приглашения.
        </p>
      </header>
      <MembersPanel
        workspaceId={context.workspace.id}
        slug={context.workspace.slug}
        myRole={context.role}
        myUserId={context.userId}
      />
    </div>
  );
}
