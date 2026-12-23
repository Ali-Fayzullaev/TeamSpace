import "server-only";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { cache } from "react";
import type { WorkspaceRole } from "@teamspace/contracts";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type WorkspaceContext = {
  userId: string;
  userName: string;
  /** Вход без регистрации: приглашения и файлы закрыты базой, через сутки всё удаляется. */
  guest: boolean;
  /** Зона профиля: в ней показывается время истории и сообщений (раздел 5.2 ТЗ). */
  userTimezone: string;
  workspace: {
    id: string;
    slug: string;
    name: string;
    timezone: string;
    archived: boolean;
    /** Идентификатор приватной темы присутствия: меняется при уходе участника. */
    presenceTopic: string;
  };
  role: WorkspaceRole;
};

/**
 * Загружает пространство по адресу под сессией пользователя.
 * Чужое или несуществующее пространство возвращает null: RLS не отдаёт строку (раздел 8.1 ТЗ).
 */
export const getWorkspaceContext = cache(async function getWorkspaceContext(
  slug: string,
): Promise<WorkspaceContext | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  // Сбой сервиса и отсутствие доступа — разные ответы: первое показывает ошибку с повтором.
  if (authError && isAuthRetryableFetchError(authError)) throw new Error("auth unavailable");
  if (!user) return null;

  const [{ data: workspace, error: workspaceError }, { data: profile, error: profileError }] =
    await Promise.all([
      supabase
        .from("workspaces")
        .select("id, slug, name, timezone, archived_at, presence_topic")
        .eq("slug", slug)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("display_name, timezone")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);
  if (workspaceError || profileError) throw new Error("workspace load failed");
  if (!workspace) return null;

  const { data: membership, error: membershipError } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (membershipError) throw new Error("membership load failed");
  if (!membership) return null;

  return {
    userId: user.id,
    userName: profile?.display_name ?? "Участник",
    guest: user.is_anonymous === true,
    userTimezone: profile?.timezone ?? workspace.timezone,
    workspace: {
      id: workspace.id,
      slug: workspace.slug,
      name: workspace.name,
      timezone: workspace.timezone,
      archived: Boolean(workspace.archived_at),
      presenceTopic: workspace.presence_topic,
    },
    role: membership.role as WorkspaceRole,
  };
});
