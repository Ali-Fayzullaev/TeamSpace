"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { passwordSchema } from "@teamspace/contracts";
import { SubmitButton } from "@/components/ui/submit-button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";

export function NewPasswordForm() {
  const router = useRouter();
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabase.auth.getUser().then(({ data }) => setHasSession(Boolean(data.user)));
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = passwordSchema.safeParse(new FormData(event.currentTarget).get("password"));
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Проверьте пароль");
      return;
    }
    setError(null);
    setPending(true);
    const supabase = createSupabaseBrowserClient();
    const { error: updateError } = await supabase.auth.updateUser({ password: parsed.data });
    if (updateError) {
      setPending(false);
      setError("Не удалось сменить пароль. Запросите новую ссылку.");
      return;
    }
    router.replace("/workspaces");
    router.refresh();
  }

  if (hasSession === false) {
    return (
      <FormMessage tone="error">
        Ссылка устарела или уже использована. Запросите новую на странице восстановления.
      </FormMessage>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Input
        name="password"
        type="password"
        autoComplete="new-password"
        label="Новый пароль"
        hint="Не короче 8 символов"
        required
      />
      <SubmitButton loading={pending} disabled={hasSession !== true} className="w-full">
        Сохранить пароль
      </SubmitButton>
    </form>
  );
}
