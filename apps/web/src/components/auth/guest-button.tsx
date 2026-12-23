"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { useHydrated } from "@/components/ui/use-hydrated";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";

const BUSY = "Сейчас демо открывают слишком часто. Попробуйте через час.";

/** Временный вход без почты и пароля. База создаёт гостю своё пространство с примером. */
export function GuestButton({ primary }: { primary: boolean }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setError(null);
    const supabase = createSupabaseBrowserClient();
    // Вернувшийся гость попадает в своё пространство, новый вход заводим только без прежнего.
    const { data: current } = await supabase.auth.getUser();
    const entered = current.user?.is_anonymous
      ? { error: null }
      : await supabase.auth.signInAnonymously();
    const started = entered.error ? null : await supabase.rpc("start_guest");
    const place = started?.data?.[0];
    if (!place) {
      const busy =
        entered.error?.code === "over_request_rate_limit" ||
        started?.error?.message === "RATE_LIMITED";
      setError(busy ? BUSY : "Не удалось открыть демо. Попробуйте ещё раз через минуту.");
      setPending(false);
      return;
    }
    router.push(`/w/${place.slug}/chat/${place.channel_id}`);
    router.refresh();
  }

  return (
    <div className={cn("flex flex-col gap-3", primary && "max-sm:w-full")}>
      <Button
        variant={primary ? "primary" : "secondary"}
        loading={pending}
        disabled={!hydrated}
        onClick={() => void start()}
        className={cn("w-full", primary && "h-11! px-6!")}
      >
        Попробовать без регистрации
      </Button>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
    </div>
  );
}
