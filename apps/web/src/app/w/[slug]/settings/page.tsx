import { ProfileSettings, WorkspaceSettings } from "@/components/workspace/settings-panel";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { getWorkspaceContext } from "@/lib/data/workspace-context";

export const metadata = { title: "Настройки" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

type Params = Promise<{ slug: string }>;

export default async function SettingsPage({ params }: { params: Params }) {
  const { slug } = await params;
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;

  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Настройки</h1>
        <p className="text-muted text-sm">Профиль, внешний вид и пространство.</p>
      </header>
      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileSettings userId={context.userId} />
        <WorkspaceSettings
          workspaceId={context.workspace.id}
          name={context.workspace.name}
          timezone={context.workspace.timezone}
          role={context.role}
          archived={context.workspace.archived}
          userId={context.userId}
        />
      </div>
    </div>
  );
}
