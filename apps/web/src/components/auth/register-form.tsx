"use client";

import { useState, type FormEvent } from "react";
import { registerSchema } from "@teamspace/contracts";
import { SubmitButton } from "@/components/ui/submit-button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";
import { confirmationRedirect } from "./redirects";
import { ResendConfirmation } from "./resend-confirmation";

type Field = "displayName" | "email" | "password";
type Errors = Partial<Record<Field, string>>;

export function RegisterForm({ next }: { next: string }) {
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = registerSchema.safeParse({
      displayName: data.get("displayName"),
      email: data.get("email"),
      password: data.get("password"),
    });
    if (!parsed.success) {
      const found: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as Field | undefined;
        if (key) found[key] ??= issue.message;
      }
      setErrors(found);
      return;
    }

    setErrors({});
    setFormError(null);
    setPending(true);
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: { display_name: parsed.data.displayName },
        emailRedirectTo: confirmationRedirect(next),
      },
    });
    setPending(false);
    if (error) {
      setFormError(
        error.code === "weak_password"
          ? "Пароль слишком простой. Добавьте буквы и цифры."
          : "Не удалось зарегистрироваться. Попробуйте позже.",
      );
      return;
    }
    setSentTo(parsed.data.email);
  }

  if (sentTo) {
    return (
      <>
        <FormMessage tone="info">
          Мы отправили письмо на {sentTo}. Откройте ссылку в нём в этом же браузере, чтобы
          подтвердить адрес.
        </FormMessage>
        <ResendConfirmation email={sentTo} next={next} justSent />
      </>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormMessage tone="error">{formError}</FormMessage> : null}
      <Input
        name="displayName"
        autoComplete="name"
        label="Имя"
        hint="Так вас увидят коллеги"
        error={errors.displayName}
        required
      />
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
        autoComplete="new-password"
        label="Пароль"
        hint="Не короче 8 символов"
        error={errors.password}
        required
      />
      <SubmitButton loading={pending} className="mt-1 w-full">
        Создать аккаунт
      </SubmitButton>
    </form>
  );
}
