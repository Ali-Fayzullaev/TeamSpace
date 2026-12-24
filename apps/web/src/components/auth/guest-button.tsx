"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { useHydrated } from "@/components/ui/use-hydrated";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";

const BUSY = "Сейчас демо открывают слишком часто. Попробуйте через час.";
const FAILED = "Не удалось открыть демо. Попробуйте ещё раз через минуту.";
/** Если Supabase не отвечает, браузер ждал бы минутами. Обычно вход занимает до 5 секунд. */
const TIMEOUT_MS = 20_000;

type Entered = { path: string } | { error: string };

async function enter(): Promise<Entered> {
  const supabase = createSupabaseBrowserClient();
  // Вернувшийся гость попадает в своё пространство, новый вход заводим только без прежнего.
  const { data: current } = await supabase.auth.getUser();
  const signedIn = current.user?.is_anonymous
    ? { error: null }
    : await supabase.auth.signInAnonymously();
  if (signedIn.error) {
    return { error: signedIn.error.code === "over_request_rate_limit" ? BUSY : FAILED };
  }
  const started = await supabase.rpc("start_guest");
  const place = started.data?.[0];
  if (!place) return { error: started.error?.message === "RATE_LIMITED" ? BUSY : FAILED };
  return { path: `/w/${place.slug}/chat/${place.channel_id}` };
}

/** Временный вход без почты и пароля. База создаёт гостю своё пространство с примером. */
export function GuestButton({ primary }: { primary: boolean }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setError(null);
    // Опоздавший вход не мешает: повторное нажатие откроет то же пространство.
    const timeout = new Promise<Entered>((resolve) =>
      setTimeout(() => resolve({ error: FAILED }), TIMEOUT_MS),
    );
    const entered = await Promise.race([enter(), timeout]).catch(() => ({ error: FAILED }));
    if ("error" in entered) {
      setError(entered.error);
      setPending(false);
      return;
    }
    router.push(entered.path);
    router.refresh();
  }

  return (
    // Ширину задаёт кнопка: длинное сообщение об ошибке переносится, а не растягивает её.
    <div className={cn("flex flex-col gap-3", primary && "w-full sm:w-min")}>
      <Button
        variant={primary ? "primary" : "secondary"}
        loading={pending}
        disabled={!hydrated}
        onClick={() => void start()}
        // До загрузки скриптов кнопка ещё не нажимается, но выглядит как обычно и не мигает.
        className={cn("w-full", primary && "h-11! px-6!", !hydrated && "disabled:opacity-100!")}
      >
        Попробовать без регистрации
      </Button>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
    </div>
  );
}
