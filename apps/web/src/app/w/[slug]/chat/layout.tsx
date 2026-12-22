import type { ReactNode } from "react";
import { ChatFrame } from "@/components/chat/channel-list";
import { ChatProvider } from "@/components/chat/chat-provider";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listChannels } from "@/lib/data/chat";
import { listMembers } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";

export default async function ChatLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;
  const { workspace } = context;
  const [channels, members] = await Promise.all([
    listChannels(workspace.id),
    listMembers(workspace.id),
  ]);
  return (
    <ChatProvider
      key={workspace.id}
      workspaceId={workspace.id}
      slug={workspace.slug}
      timezone={context.userTimezone}
      userId={context.userId}
      role={context.role}
      archived={workspace.archived}
      channels={channels}
      members={members}
    >
      <ChatFrame>{children}</ChatFrame>
    </ChatProvider>
  );
}
