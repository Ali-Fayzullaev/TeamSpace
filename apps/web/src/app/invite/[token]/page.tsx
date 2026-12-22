import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { InviteAccept } from "@/components/workspace/invite-accept";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Приглашение", robots: { index: false, follow: false } };
export const instant = false;

/** Страница приглашения: предпросмотр до подтверждения. Принятие — только по явному действию. */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);

  return (
    <AuthShell
      title="Приглашение в пространство"
      description="Проверьте название и роль перед вступлением."
    >
      <InviteAccept token={token} />
    </AuthShell>
  );
}
