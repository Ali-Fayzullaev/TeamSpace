"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { displayNameSchema, timezoneSchema } from "@teamspace/contracts";
import { SubmitButton } from "@/components/ui/submit-button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";

export function OnboardingForm({
  userId,
  initialName,
  next,
}: {
  userId: string;
  initialName: string;
  next: string;
}) {
  const router = useRouter();
  const [detectedZone] = useState(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Moscow";
    } catch {
      return "Europe/Moscow";
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = displayNameSchema.safeParse(data.get("displayName"));
    const zone = timezoneSchema.safeParse(data.get("timezone"));
    if (!name.success || !zone.success) {
      setError(
        name.success
          ? (zone.error?.issues[0]?.message ?? "Проверьте поля")
          : (name.error.issues[0]?.message ?? "Проверьте поля"),
      );
      return;
    }

    setError(null);
    setPending(true);
    const supabase = createSupabaseBrowserClient();
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ display_name: name.data, timezone: zone.data })
      .eq("user_id", userId);
    if (updateError) {
      setPending(false);
      setError("Не удалось сохранить профиль. Попробуйте ещё раз.");
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Input
        name="displayName"
        label="Ваше имя"
        defaultValue={initialName}
        autoComplete="name"
        required
      />
      <Input
        name="timezone"
        label="Часовой пояс"
        defaultValue={detectedZone}
        hint="Определён по браузеру. Сроки задач и напоминания считаются по нему."
        required
      />
      <SubmitButton loading={pending} className="w-full">
        Продолжить
      </SubmitButton>
    </form>
  );
}
