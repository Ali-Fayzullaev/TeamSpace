import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { LAST_WORKSPACE_COOKIE, pickWorkspace } from "@/lib/last-workspace";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Переход вошедшего с главной страницы в последнее доступное пространство. */
export async function GET(request: NextRequest) {
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return go("/login");

  const { data } = await supabase
    .from("workspace_members")
    .select("workspaces ( slug, archived_at )")
    .eq("user_id", user.id)
    .order("joined_at", { ascending: true });
  const items = (data ?? []).flatMap((row) =>
    row.workspaces
      ? [{ slug: row.workspaces.slug, archived: Boolean(row.workspaces.archived_at) }]
      : [],
  );
  const slug = pickWorkspace(items, (await cookies()).get(LAST_WORKSPACE_COOKIE)?.value);
  // Без пространств и при сбое запроса список сам объяснит, что делать.
  return go(slug ? `/w/${slug}/today` : "/workspaces");
}
