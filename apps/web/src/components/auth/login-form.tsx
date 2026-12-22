"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { loginSchema } from "@teamspace/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";

type Errors = Partial<Record<"email" | "password", string>>;

export function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(
    linkError ? "Ссылка устарела или уже использована. Запросите новую." : null,
  );
  const [pending, setPending] = useState(false);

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
    setPending(true);
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) {
      setPending(false);
      // Одинаковый текст для неверного пароля и несуществующего адреса (не раскрываем регистрацию).
      setFormError(
        error.code === "email_not_confirmed"
          ? "Подтвердите адрес по письму, затем войдите."
          : "Неверный email или пароль.",
      );
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormMessage tone="error">{formError}</FormMessage> : null}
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
      <Button type="submit" loading={pending} className="mt-1 w-full">
        Войти
      </Button>
    </form>
  );
}
