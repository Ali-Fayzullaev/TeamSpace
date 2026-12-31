import { Suspense, type ReactNode } from "react";
import { LiveProvider } from "@/components/live/live-provider";
import { AppShell } from "@/components/shell/app-shell";
import { QueryProvider } from "@/components/providers/query-provider";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { Skeleton } from "@/components/ui/skeleton";
import { listMembers } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { preloadAppFont } from "@/lib/fonts";

type Params = Promise<{ slug: string }>;

/** Оболочка пространства. Данные читаются под сессией; чужое пространство не раскрывается. */
export default function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Params;
}) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ResolvedWorkspace params={params}>{children}</ResolvedWorkspace>
    </Suspense>
  );
}

async function ResolvedWorkspace({ children, params }: { children: ReactNode; params: Params }) {
  preloadAppFont();
  const { slug } = await params;
  const context = await getWorkspaceContext(slug);

  if (!context) {
    return <UnavailableState standalone />;
  }

  const { workspace } = context;
  const members = await listMembers(workspace.id);
  return (
    // Ключ: при смене пространства подписки и кэш прежней команды сбрасываются.
    <QueryProvider key={workspace.id}>
      <LiveProvider
        workspaceId={workspace.id}
        slug={workspace.slug}
        userId={context.userId}
        role={context.role}
        guest={context.guest}
        archived={workspace.archived}
        timezone={context.userTimezone}
        members={members}
        presenceTopic={workspace.presenceTopic}
      >
        <AppShell workspaceName={workspace.name} userName={context.userName}>
          {children}
        </AppShell>
      </LiveProvider>
    </QueryProvider>
  );
}

function ShellFallback() {
  return (
    <div className="flex min-h-dvh" data-side="page" aria-busy="true" aria-live="polite">
      <div className="side:w-(--side-width) hidden w-[88px] shrink-0 lg:block" />
      <div className="flex min-w-0 flex-1 flex-col gap-4 px-3 pt-17 md:px-4 lg:pt-4 lg:pl-0">
        <Skeleton className="h-11 w-56 rounded-full" />
        <Skeleton className="h-28 w-full rounded-[var(--radius-panel)]" />
        <Skeleton className="h-80 w-full rounded-[var(--radius-panel)]" />
      </div>
    </div>
  );
}
