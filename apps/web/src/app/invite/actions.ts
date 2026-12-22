"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { describeAppError, normalizeDbError } from "@teamspace/contracts";
import { INVITE_COOKIE, INVITE_COOKIE_PATH } from "@/lib/invite-cookie";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Явное принятие приглашения. Origin проверяет Next.js для всех Server Actions. */
export async function acceptInvite(): Promise<{ error: string }> {
  const store = await cookies();
  const token = store.get(INVITE_COOKIE)?.value;
  if (!token) return { error: "Время ожидания истекло. Откройте ссылку приглашения ещё раз." };

  const supabase = await createSupabaseServerClient();
  const { data: workspaceId, error } = await supabase.rpc("accept_invite", { p_token: token });
  if (error || !workspaceId) return { error: describeAppError(normalizeDbError(error)) };

  store.delete({ name: INVITE_COOKIE, path: INVITE_COOKIE_PATH });
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("slug")
    .eq("id", workspaceId)
    .maybeSingle();
  redirect(workspace ? `/w/${workspace.slug}/today` : "/workspaces");
}
