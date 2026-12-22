"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  WORKSPACE_ROLE_LABELS,
  describeAppError,
  displayNameSchema,
  normalizeDbError,
  timezoneSchema,
  workspaceNameSchema,
  type AppError,
  type WorkspaceRole,
} from "@teamspace/contracts";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

function toAppError(error: unknown): AppError {
  return normalizeDbError(error as { message?: string; details?: string | null; code?: string });
}

function fail(error: unknown): never {
  throw toAppError(error);
}

const TIMEZONES = [
  "Europe/Moscow",
  "Europe/Kaliningrad",
  "Europe/Samara",
  "Asia/Yekaterinburg",
  "Asia/Novosibirsk",
  "Asia/Vladivostok",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Almaty",
  "UTC",
];

export function ProfileSettings({ userId }: { userId: string }) {
  const { notify } = useToast();
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<"displayName" | "timezone", string>>>({});

  const profile = useQuery({
    queryKey: ["profile", userId],
    queryFn: async () => {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("profiles")
        .select("display_name, timezone")
        .eq("user_id", userId)
        .single();
      if (error) fail(error);
      return data;
    },
  });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = displayNameSchema.safeParse(data.get("displayName"));
    const zone = timezoneSchema.safeParse(data.get("timezone"));
    if (!name.success || !zone.success) {
      setErrors({
        displayName: name.success ? undefined : name.error.issues[0]?.message,
        timezone: zone.success ? undefined : zone.error.issues[0]?.message,
      });
      return;
    }
    setErrors({});
    setSaving(true);
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name.data, timezone: zone.data })
      .eq("user_id", userId);
    setSaving(false);
    if (error) {
      notify({
        tone: "error",
        title: "Не удалось сохранить",
        description: describeAppError(toAppError(error)),
      });
      return;
    }
    notify({ tone: "success", title: "Профиль сохранён" });
    profile.refetch();
  }

  return (
    <section
      aria-labelledby="profile-title"
      className="border-border bg-surface flex flex-col gap-5 rounded-[var(--radius-card)] border p-5"
    >
      <h2 id="profile-title" className="text-base font-semibold">
        Профиль
      </h2>
      {profile.data ? (
        <form
          key={profile.dataUpdatedAt}
          onSubmit={onSubmit}
          noValidate
          className="flex flex-col gap-5"
        >
          <Input
            name="displayName"
            label="Имя"
            defaultValue={profile.data.display_name}
            error={errors.displayName}
            required
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="timezone" className="text-[13px] font-medium">
              Часовой пояс
            </label>
            <select
              id="timezone"
              name="timezone"
              defaultValue={profile.data.timezone}
              className="border-border bg-surface h-10 rounded-[var(--radius-control)] border px-3 text-sm"
            >
              {Array.from(new Set([profile.data.timezone, ...TIMEZONES])).map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
            {errors.timezone ? <p className="text-danger text-xs">{errors.timezone}</p> : null}
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Тема оформления</p>
            <ThemeSwitcher />
          </div>
          <div>
            <Button type="submit" loading={saving}>
              Сохранить профиль
            </Button>
            <Link
              href="/reset-password/new"
              className="text-primary ml-4 text-sm font-medium underline-offset-4 hover:underline"
            >
              Сменить пароль
            </Link>
          </div>
        </form>
      ) : profile.isError ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-danger text-sm">Не удалось загрузить профиль.</p>
          <Button variant="secondary" size="sm" onClick={() => profile.refetch()}>
            Повторить
          </Button>
        </div>
      ) : (
        <div
          className="bg-surface-muted h-32 animate-pulse rounded-[var(--radius-control)]"
          aria-busy="true"
        />
      )}
    </section>
  );
}

export function WorkspaceSettings({
  workspaceId,
  name,
  timezone,
  role,
  archived,
  userId,
}: {
  workspaceId: string;
  name: string;
  timezone: string;
  role: WorkspaceRole;
  archived: boolean;
  userId: string;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const canEdit = role === "owner" || role === "admin";
  const isOwner = role === "owner";
  const [nameError, setNameError] = useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const save = useMutation({
    mutationFn: async (form: { name: string; timezone: string }) => {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("update_workspace", {
        p_workspace: workspaceId,
        p_name: form.name,
        p_timezone: form.timezone,
      });
      if (error) fail(error);
    },
    onSuccess: () => {
      notify({ tone: "success", title: "Пространство сохранено" });
      router.refresh();
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Не сохранено",
        description: describeAppError(error as unknown as AppError),
      }),
  });

  const leave = useMutation({
    mutationFn: async () => {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("leave_workspace", { p_workspace: workspaceId });
      if (error) fail(error);
    },
    onSuccess: () => {
      router.replace("/workspaces");
      router.refresh();
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Не удалось выйти",
        description: describeAppError(error as unknown as AppError),
      }),
  });

  const archive = useMutation({
    mutationFn: async (nextArchived: boolean) => {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("set_workspace_archived", {
        p_workspace: workspaceId,
        p_archived: nextArchived,
      });
      if (error) fail(error);
    },
    onSuccess: (_, nowArchived) => {
      setArchiveOpen(false);
      notify({
        tone: "success",
        title: nowArchived ? "Пространство в архиве" : "Пространство восстановлено",
      });
      router.refresh();
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Не выполнено",
        description: describeAppError(error as unknown as AppError),
      }),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = workspaceNameSchema.safeParse(data.get("name"));
    if (!parsed.success) {
      setNameError(parsed.error.issues[0]?.message ?? "Проверьте название");
      return;
    }
    setNameError(null);
    save.mutate({ name: parsed.data, timezone: String(data.get("timezone")) });
  }

  return (
    <section
      aria-labelledby="workspace-title"
      className="border-border bg-surface flex flex-col gap-6 rounded-[var(--radius-card)] border p-5"
    >
      <div className="flex flex-col gap-5">
        <h2 id="workspace-title" className="text-base font-semibold">
          Пространство
        </h2>
        {archived ? (
          <p className="text-warning text-sm">
            Пространство в архиве: содержимое доступно только для чтения.
          </p>
        ) : canEdit ? (
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
            <Input
              name="name"
              label="Название"
              defaultValue={name}
              error={nameError ?? undefined}
              required
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="workspace-tz" className="text-[13px] font-medium">
                Часовой пояс пространства
              </label>
              <select
                id="workspace-tz"
                name="timezone"
                defaultValue={timezone}
                className="border-border bg-surface h-10 rounded-[var(--radius-control)] border px-3 text-sm"
              >
                {Array.from(new Set([timezone, ...TIMEZONES])).map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Button type="submit" loading={save.isPending}>
                Сохранить
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-muted text-sm">
            Название и часовой пояс меняют владелец и администраторы.
          </p>
        )}
      </div>

      {isOwner ? <TransferOwnership workspaceId={workspaceId} userId={userId} /> : null}

      <div className="border-border flex flex-col gap-3 border-t pt-5">
        <h3 className="text-sm font-semibold">Опасная зона</h3>
        {isOwner ? (
          <div className="flex flex-wrap items-center gap-3">
            {archived ? (
              <Button
                variant="secondary"
                loading={archive.isPending}
                onClick={() => archive.mutate(false)}
              >
                Восстановить из архива
              </Button>
            ) : (
              <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
                <DialogTrigger asChild>
                  <Button variant="secondary">Архивировать пространство</Button>
                </DialogTrigger>
                <DialogContent
                  title="Архивировать пространство?"
                  description={`Участники «${name}» смогут только читать. Восстановить можно в любой момент.`}
                  size="sm"
                  footer={
                    <>
                      <DialogClose asChild>
                        <Button variant="secondary">Отмена</Button>
                      </DialogClose>
                      <Button
                        variant="danger"
                        loading={archive.isPending}
                        onClick={() => archive.mutate(true)}
                      >
                        Архивировать
                      </Button>
                    </>
                  }
                />
              </Dialog>
            )}
            <p className="text-muted text-xs">В архиве содержимое доступно для чтения.</p>
          </div>
        ) : (
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">Выйти из пространства</Button>
            </DialogTrigger>
            <DialogContent
              title="Выйти из пространства?"
              description={`Вы потеряете доступ к «${name}». Вернуться можно по новому приглашению.`}
              footer={
                <>
                  <DialogClose asChild>
                    <Button variant="secondary">Отмена</Button>
                  </DialogClose>
                  <Button variant="danger" loading={leave.isPending} onClick={() => leave.mutate()}>
                    Выйти
                  </Button>
                </>
              }
              size="sm"
            />
          </Dialog>
        )}
        {isOwner ? (
          <p className="text-muted text-xs">Владелец не может выйти, пока не передаст владение.</p>
        ) : null}
        {role ? <p className="sr-only">Ваша роль: {WORKSPACE_ROLE_LABELS[role]}</p> : null}
      </div>
    </section>
  );
}

function TransferOwnership({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const router = useRouter();
  const { notify } = useToast();
  const [target, setTarget] = useState("");

  const members = useQuery({
    queryKey: ["members", workspaceId],
    queryFn: async () => {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("list_members", { p_workspace: workspaceId });
      if (error) fail(error);
      return data ?? [];
    },
  });

  const transfer = useMutation({
    mutationFn: async () => {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("transfer_ownership", {
        p_workspace: workspaceId,
        p_new_owner: target,
      });
      if (error) fail(error);
    },
    onSuccess: () => {
      notify({
        tone: "success",
        title: "Владение передано",
        description: "Теперь вы администратор.",
      });
      router.refresh();
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Не передано",
        description: describeAppError(error as unknown as AppError),
      }),
  });

  const candidates = (members.data ?? []).filter((m) => m.user_id !== userId);

  return (
    <div className="border-border flex flex-col gap-3 border-t pt-5">
      <h3 className="text-sm font-semibold">Передать владение</h3>
      <p className="text-muted text-xs">
        После передачи прежний владелец становится администратором. Действие необратимо без нового
        владельца.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="transfer-target" className="text-[13px] font-medium">
            Новый владелец
          </label>
          <select
            id="transfer-target"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            className="border-border bg-surface h-10 min-w-[220px] rounded-[var(--radius-control)] border px-3 text-sm"
          >
            <option value="">Выберите участника</option>
            {candidates.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name} · {WORKSPACE_ROLE_LABELS[m.role as WorkspaceRole]}
              </option>
            ))}
          </select>
        </div>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="secondary" disabled={!target}>
              Передать владение
            </Button>
          </DialogTrigger>
          <DialogContent
            title="Передать владение?"
            description="Вы станете администратором. Подтвердите действие."
            size="sm"
            footer={
              <>
                <DialogClose asChild>
                  <Button variant="secondary">Отмена</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button
                    variant="danger"
                    loading={transfer.isPending}
                    onClick={() => transfer.mutate()}
                  >
                    Передать
                  </Button>
                </DialogClose>
              </>
            }
          />
        </Dialog>
      </div>
    </div>
  );
}
