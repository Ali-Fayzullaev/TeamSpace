"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { loginSchema } from "@teamspace/contracts";
import { SubmitButton } from "@/components/ui/submit-button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";
import { ResendConfirmation } from "./resend-confirmation";

type Errors = Partial<Record<"email" | "password", string>>;

export function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(
    linkError
      ? "Ссылка устарела, уже использована или открыта в другом браузере. Если вы подтверждали адрес, просто войдите."
      : null,
  );
  const [pending, setPending] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = loginSchema.safeParse({
      email: data.get("email"),
      password: data.get("password"),
    });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "email" || key === "password") next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }

    setErrors({});
    setFormError(null);
    setUnconfirmed(null);
    setPending(true);
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) {
      setPending(false);
      if (error.code === "email_not_confirmed") setUnconfirmed(parsed.data.email);
      // Одинаковый текст для неверного пароля и несуществующего адреса (не раскрываем регистрацию).
      setFormError(
        error.code === "email_not_confirmed"
          ? "Подтвердите адрес по письму, затем войдите."
          : error.code === "invalid_credentials"
            ? "Неверный email или пароль."
            : "Не удалось войти. Попробуйте ещё раз через минуту.",
      );
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormMessage tone="error">{formError}</FormMessage> : null}
      {unconfirmed ? (
        <ResendConfirmation key={unconfirmed} email={unconfirmed} next={next} justSent={false} />
      ) : null}
      <Input
        name="email"
        type="email"
        autoComplete="email"
        label="Email"
        error={errors.email}
        required
      />
      <Input
        name="password"
        type="password"
        autoComplete="current-password"
        label="Пароль"
        error={errors.password}
        required
      />
      <SubmitButton loading={pending} className="mt-1 w-full">
        Войти
      </SubmitButton>
    </form>
  );
}
