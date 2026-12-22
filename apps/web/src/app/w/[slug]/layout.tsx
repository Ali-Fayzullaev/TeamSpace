import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { QueryProvider } from "@/components/providers/query-provider";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { Skeleton } from "@/components/ui/skeleton";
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
    return <UnavailableState />;
  }

  return (
    <QueryProvider>
      <AppShell
        workspaceSlug={context.workspace.slug}
        workspaceName={context.workspace.name}
        userName={context.userName}
      >
        {children}
      </AppShell>
    </QueryProvider>
  );
}

function ShellFallback() {
  return (
    <div className="flex min-h-dvh flex-col" aria-busy="true" aria-live="polite">
      <div className="border-border h-16 border-b" />
      <div className="flex flex-1 flex-col gap-4 p-8">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-40 w-full max-w-[1040px]" />
      </div>
    </div>
  );
}
