"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, MessageSquare, Search } from "@/components/ui/icons";
import { useState } from "react";
import {
  INVITABLE_ROLES,
  WORKSPACE_ROLE_LABELS,
  describeAppError,
  normalizeDbError,
  type WorkspaceRole,
} from "@teamspace/contracts";
import { useOpenDirect } from "@/components/chat/direct";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { useOnline } from "@/components/live/live-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader, SECTION_TITLE } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { fetchMembers, membersKey } from "@/lib/live/members";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Invite = {
  id: string;
  role: WorkspaceRole;
  expires_at: string;
  revoked_at: string | null;
  used_at: string | null;
  created_at: string;
};

const ASSIGNABLE: WorkspaceRole[] = ["owner", "admin", "member", "viewer"];

function fail(error: unknown): never {
  throw normalizeDbError(error as { message?: string; details?: string | null; code?: string });
}

/** Состав пространства и приглашения. Все изменения проверяются в базе; здесь только отображение и подтверждение. */
export function MembersPanel({
  workspaceId,
  myRole,
  myUserId,
  archived,
  guest,
}: {
  workspaceId: string;
  myRole: WorkspaceRole;
  myUserId: string;
  archived: boolean;
  /** Гость без регистрации никого не приглашает. */
  guest: boolean;
}) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const canManage = myRole === "owner" || myRole === "admin";
  const [inviteRole, setInviteRole] = useState<(typeof INVITABLE_ROLES)[number]>("member");
  const [freshLink, setFreshLink] = useState<{ url: string; expires: string } | null>(null);

  const members = useQuery({
    queryKey: membersKey(workspaceId),
    queryFn: () => fetchMembers(workspaceId),
  });
  const online = useOnline();
  const direct = useOpenDirect();
  const canWrite = !archived && myRole !== "viewer";
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase("ru");
  const visible = (members.data ?? []).filter((member) =>
    member.display_name.toLocaleLowerCase("ru").includes(needle),
  );

  const invites = useQuery({
    queryKey: ["invites", workspaceId],
    enabled: canManage && !guest,
    queryFn: async () => {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("list_invites", { p_workspace: workspaceId });
      if (error) fail(error);
      return (data ?? []) as Invite[];
    },
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["members", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["invites", workspaceId] });
  };

  const createInvite = useMutation({
    mutationFn: async () => {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("create_invite", {
        p_workspace: workspaceId,
        p_role: inviteRole,
        p_days: 7,
      });
      if (error) fail(error);
      return data?.[0];
    },
    onSuccess: (row) => {
      if (row) {
        setFreshLink({
          url: `${window.location.origin}/invite/${row.token}`,
          expires: row.expires_at,
        });
      }
      refresh();
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Не удалось создать ссылку",
        description: describeAppError(error as never),
      }),
  });

  const revoke = useMutation({
    mutationFn: async (inviteId: string) => {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("revoke_invite", { p_invite: inviteId });
      if (error) fail(error);
    },
    onSuccess: () => {
      notify({ tone: "success", title: "Ссылка отозвана" });
      refresh();
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Не удалось отозвать",
        description: describeAppError(error as never),
      }),
  });

  const changeRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: WorkspaceRole }) => {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("change_member_role", {
        p_workspace: workspaceId,
        p_user: userId,
        p_role: role,
      });
      if (error) fail(error);
    },
    onSuccess: () => {
      notify({ tone: "success", title: "Роль изменена" });
      refresh();
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Роль не изменена",
        description: describeAppError(error as never),
      }),
  });

  const removeMember = useMutation({
    mutationFn: async (userId: string) => {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("remove_member", {
        p_workspace: workspaceId,
        p_user: userId,
      });
      if (error) fail(error);
    },
    onSuccess: () => {
      notify({ tone: "success", title: "Участник исключён" });
      refresh();
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Не удалось исключить",
        description: describeAppError(error as never),
      }),
  });

  const isOpen = (invite: Invite) =>
    !invite.revoked_at && !invite.used_at && new Date(invite.expires_at) > new Date();
  const current = invites.data?.filter(isOpen) ?? [];
  const past = invites.data?.filter((invite) => !isOpen(invite)) ?? [];
  const inviteList = (items: Invite[]) => (
    <ul className="divide-border border-border divide-y rounded-[var(--radius-card)] border">
      {items.map((invite) => {
        const active = isOpen(invite);
        return (
          <li
            key={invite.id}
            className="flex min-h-12 flex-wrap items-center justify-between gap-3 py-2 pr-3 pl-4"
          >
            <div className="text-sm">
              <span className="font-medium">{WORKSPACE_ROLE_LABELS[invite.role]}</span>
              <span className="text-muted">
                {" "}
                · создана {new Date(invite.created_at).toLocaleDateString("ru-RU")}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={active ? "success" : "neutral"}>
                {invite.used_at
                  ? "Использована"
                  : invite.revoked_at
                    ? "Отозвана"
                    : active
                      ? "Действует"
                      : "Истекла"}
              </Badge>
              {active ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => revoke.mutate(invite.id)}
                  loading={revoke.isPending}
                >
                  Отозвать
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1104px] flex-col gap-10">
      <PageHeader
        title="Участники"
        description="Состав пространства и роли: они определяют, что человек может делать."
      />

      <section aria-labelledby="members-list" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="members-list" className={SECTION_TITLE}>
            Состав
            <span className="text-muted tabular font-medium">{members.data?.length}</span>
          </h2>
          <label className="border-border bg-card field-focus flex h-9 items-center gap-2 rounded-[var(--radius-control)] border px-3 max-sm:w-full sm:w-60 pointer-coarse:h-11">
            <Search className="text-muted size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">Поиск участника</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Имя"
              className="placeholder:text-muted min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
        </div>
        {members.isPending ? (
          <div className="flex flex-col gap-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : members.isError ? (
          <div className="flex flex-col items-start gap-3 p-5">
            <p className="text-danger text-sm">
              {describeAppError(normalizeDbError(members.error))}
            </p>
            <Button variant="secondary" size="sm" onClick={() => members.refetch()}>
              Повторить
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <p className="text-muted px-5 py-8 text-center text-sm">Никого не нашли</p>
        ) : (
          <ul className="divide-border border-border divide-y rounded-[var(--radius-card)] border">
            {visible.map((member) => {
              const isMe = member.user_id === myUserId;
              const editable =
                canManage &&
                !isMe &&
                member.role !== "owner" &&
                (myRole === "owner" || member.role !== "admin");
              return (
                <li
                  key={member.user_id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 pr-3 pl-4"
                >
                  <span className="relative">
                    <PersonAvatar name={member.display_name} userId={member.user_id} />
                    {online.has(member.user_id) ? (
                      <span
                        aria-hidden="true"
                        className="bg-success ring-surface absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2"
                      />
                    ) : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {member.display_name}
                      {isMe ? <span className="text-muted"> · вы</span> : null}
                    </p>
                    <p className="text-muted text-xs">
                      {online.has(member.user_id) ? "В сети · " : ""}с{" "}
                      {new Date(member.joined_at).toLocaleDateString("ru-RU")}
                    </p>
                  </div>
                  {!isMe && canWrite ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Написать: ${member.display_name}`}
                      loading={direct.opening === member.user_id}
                      onClick={() => void direct.open(member.user_id)}
                      className="pointer-coarse:h-11!"
                    >
                      <MessageSquare className="size-3.5" aria-hidden="true" />
                      Написать
                    </Button>
                  ) : null}
                  {editable ? (
                    <>
                      <Select
                        label={`Роль ${member.display_name}`}
                        hideLabel
                        inline
                        value={member.role}
                        disabled={archived || changeRole.isPending}
                        onChange={(event) =>
                          changeRole.mutate({
                            userId: member.user_id,
                            role: event.target.value as WorkspaceRole,
                          })
                        }
                        className="flex! w-[152px] [&>div]:w-full"
                      >
                        {ASSIGNABLE.filter(
                          (role) => role !== "owner" && (myRole === "owner" || role !== "admin"),
                        ).map((role) => (
                          <option key={role} value={role}>
                            {WORKSPACE_ROLE_LABELS[role]}
                          </option>
                        ))}
                      </Select>
                      <Button
                        variant="quiet"
                        size="sm"
                        className="pointer-coarse:h-11!"
                        onClick={() => {
                          if (
                            window.confirm(`Исключить «${member.display_name}» из пространства?`)
                          ) {
                            removeMember.mutate(member.user_id);
                          }
                        }}
                      >
                        Исключить
                      </Button>
                    </>
                  ) : (
                    <Badge tone={member.role === "owner" ? "primary" : "neutral"}>
                      {WORKSPACE_ROLE_LABELS[member.role]}
                    </Badge>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {canManage && !guest ? (
        <section aria-labelledby="invites" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="invites" className={SECTION_TITLE}>
                Приглашения по ссылке
              </h2>
              <p className="text-muted mt-1 text-sm">
                {archived
                  ? "Пространство в архиве: новые приглашения недоступны."
                  : "Ссылка действует 7 дней и принимается одним человеком."}
              </p>
            </div>
            <div className="flex items-end gap-2">
              <Select
                label="Роль"
                value={inviteRole}
                onChange={(event) =>
                  setInviteRole(event.target.value as (typeof INVITABLE_ROLES)[number])
                }
                className="w-40"
              >
                {INVITABLE_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {WORKSPACE_ROLE_LABELS[role]}
                  </option>
                ))}
              </Select>
              <Button
                onClick={() => createInvite.mutate()}
                loading={createInvite.isPending}
                disabled={archived}
              >
                Создать ссылку
              </Button>
            </div>
          </div>

          {freshLink ? (
            <div className="bg-primary-soft flex flex-col gap-2 rounded-[var(--radius-control)] p-4">
              <p className="text-primary text-sm font-medium">
                Ссылка показывается один раз. Скопируйте её сейчас.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="bg-surface min-w-0 flex-1 overflow-x-auto rounded-md px-3 py-2 text-xs whitespace-nowrap">
                  {freshLink.url}
                </code>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(freshLink.url);
                      notify({ tone: "success", title: "Ссылка скопирована" });
                    } catch {
                      notify({
                        tone: "error",
                        title: "Не удалось скопировать",
                        description: "Выделите ссылку и скопируйте вручную.",
                      });
                    }
                  }}
                >
                  Копировать
                </Button>
              </div>
            </div>
          ) : null}

          {current.length > 0 ? inviteList(current) : null}
          {past.length > 0 ? (
            <details className="group">
              <summary className="text-muted hover:text-text mb-2 flex w-fit cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
                Прошлые приглашения
                <span className="tabular">{past.length}</span>
                <ChevronDown
                  className="size-4 transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              {inviteList(past)}
            </details>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
