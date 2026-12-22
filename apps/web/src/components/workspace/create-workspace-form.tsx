"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createWorkspaceSchema, describeAppError, normalizeDbError } from "@teamspace/contracts";
import { SubmitButton } from "@/components/ui/submit-button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "@/components/auth/auth-shell";

const DEFAULT_TIMEZONE = "Europe/Moscow";

/** Ключ повтора живёт на время заполнения формы: повторная отправка не создаёт второе пространство. */
export function CreateWorkspaceForm({
  defaultTimezone = DEFAULT_TIMEZONE,
}: {
  defaultTimezone?: string;
}) {
  const router = useRouter();
  const [commandKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<Partial<Record<"name" | "slug", string>>>({});
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = createWorkspaceSchema.safeParse({
      name: data.get("name"),
      slug: data.get("slug"),
      timezone: data.get("timezone"),
    });
    if (!parsed.success) {
      const next: Partial<Record<"name" | "slug", string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "name" || key === "slug") next[key] ??= issue.message;
      }
      setFieldError(next);
      return;
    }

    setFieldError({});
    setError(null);
    setPending(true);
    const supabase = createSupabaseBrowserClient();
    const { data: workspaceId, error: rpcError } = await supabase.rpc("create_workspace", {
      p_name: parsed.data.name,
      p_slug: parsed.data.slug,
      p_timezone: parsed.data.timezone,
      p_command_key: commandKey,
    });
    if (rpcError || !workspaceId) {
      setPending(false);
      const appError = normalizeDbError(rpcError);
      if (appError.code === "CONFLICT" && appError.detail === "slug_taken") {
        setFieldError({ slug: describeAppError(appError) });
      } else {
        setError(describeAppError(appError));
      }
      return;
    }
    router.replace(`/w/${parsed.data.slug}/today`);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Input
        name="name"
        label="Название"
        placeholder="Например, «Студия Север»"
        error={fieldError.name}
        required
      />
      <Input
        name="slug"
        label="Адрес"
        placeholder="studio-sever"
        hint="Ссылки пространства: /w/адрес. Латиница, цифры и дефисы."
        error={fieldError.slug}
        required
      />
      <Input name="timezone" label="Часовой пояс" defaultValue={defaultTimezone} required />
      <p className="text-muted text-xs">
        В первой версии все проекты и каналы видны всем участникам пространства.
      </p>
      <SubmitButton loading={pending} className="w-full">
        Создать пространство
      </SubmitButton>
    </form>
  );
}
