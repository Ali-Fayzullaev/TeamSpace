"use client";

import { useState, type FormEvent } from "react";
import { emailSchema } from "@teamspace/contracts";
import { SubmitButton } from "@/components/ui/submit-button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";

/** Ответ одинаков для любого адреса, чтобы не раскрывать регистрацию. */
export function ResetRequestForm() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = emailSchema.safeParse(new FormData(event.currentTarget).get("email"));
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Проверьте email");
      return;
    }
    setError(null);
    setPending(true);
    const supabase = createSupabaseBrowserClient();
    const { error: requestError } = await supabase.auth.resetPasswordForEmail(parsed.data, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password/new`,
    });
    setPending(false);
    if (requestError && requestError.code === "over_email_send_rate_limit") {
      setError("Письмо уже отправлено. Повторите запрос через минуту.");
      return;
    }
    if (requestError) {
      setError("Не удалось отправить письмо. Попробуйте позже.");
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <FormMessage tone="info">
        Если такой адрес зарегистрирован, мы отправили на него ссылку для смены пароля.
      </FormMessage>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Input name="email" type="email" autoComplete="email" label="Email" required />
      <SubmitButton loading={pending} className="w-full">
        Отправить ссылку
      </SubmitButton>
    </form>
  );
}
