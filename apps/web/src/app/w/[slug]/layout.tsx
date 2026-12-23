import { Suspense, type ReactNode } from "react";
import { LiveProvider } from "@/components/live/live-provider";
import { AppShell } from "@/components/shell/app-shell";
import { QueryProvider } from "@/components/providers/query-provider";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { Skeleton } from "@/components/ui/skeleton";
import { listMembers } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";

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
    <div
      className="bg-background flex min-h-dvh"
      data-side="page"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="side:w-(--side-width) hidden w-[76px] shrink-0 lg:block" />
      <div className="bg-surface border-border min-w-0 flex-1 lg:my-2 lg:mr-2 lg:rounded-[var(--radius-card)] lg:border">
        <div className="border-border bg-background h-14 border-b lg:hidden" />
        <div className="mx-auto flex max-w-[1168px] flex-col gap-8 px-4 pt-5 md:px-8 md:pt-6">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    </div>
  );
}
