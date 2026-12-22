import type { ReactNode } from "react";
import { ChatFrame } from "@/components/chat/channel-list";
import { ChatProvider } from "@/components/chat/chat-provider";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listChannels } from "@/lib/data/chat";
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
  const channels = await listChannels(context.workspace.id);
  return (
    <ChatProvider key={context.workspace.id} channels={channels}>
      <ChatFrame>{children}</ChatFrame>
    </ChatProvider>
  );
}
