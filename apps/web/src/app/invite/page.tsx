import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WORKSPACE_ROLE_LABELS } from "@teamspace/contracts";
import { AuthShell, FormMessage } from "@/components/auth/auth-shell";
import { InviteAccept } from "@/components/workspace/invite-accept";
import { INVITE_COOKIE } from "@/lib/invite-cookie";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Приглашение",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const instant = false;

/** Предпросмотр приглашения: название и роль видны до подтверждения. */
export default async function InvitePage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Приглашение принимает постоянный аккаунт, а не гость без регистрации.
  if (!user || user.is_anonymous) redirect("/login?next=%2Finvite");

  const token = (await cookies()).get(INVITE_COOKIE)?.value;
  const { data, error } = token
    ? await supabase.rpc("preview_invite", { p_token: token })
    : { data: null, error: null };
  if (error) throw new Error("invite preview failed");
  const invite = data?.[0];

  if (invite?.member_slug) {
    return (
      <AuthShell title="Вы уже в пространстве" description="Ваша роль не изменилась.">
        <Link
          href={`/w/${invite.member_slug}/today`}
          className="bg-primary text-on-primary hover:bg-primary-hover flex h-10 items-center justify-center rounded-[var(--radius-control)] px-4 text-sm font-medium pointer-coarse:h-11"
        >
          Перейти в «{invite.workspace_name}»
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Приглашение в пространство"
      description={invite?.is_valid ? "Проверьте название и роль перед вступлением." : undefined}
    >
      {invite?.is_valid ? (
        <InviteAccept
          workspaceName={invite.workspace_name}
          roleLabel={WORKSPACE_ROLE_LABELS[invite.role]}
        />
      ) : (
        <FormMessage tone="error">
          Ссылка недействительна: она отозвана, истекла или уже использована. Попросите коллегу
          выслать новую.
        </FormMessage>
      )}
    </AuthShell>
  );
}
