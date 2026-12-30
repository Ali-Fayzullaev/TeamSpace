"use client";

import { Loader2 } from "@/components/ui/icons";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { useHydrated } from "@/components/ui/use-hydrated";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";

const WAITING = "Готовим пример…";
const BUSY = "Сейчас демо открывают слишком часто. Попробуйте через час.";
const FAILED = "Не удалось открыть демо. Попробуйте ещё раз через минуту.";
/** Если Supabase не отвечает, браузер ждал бы минутами. Обычно вход занимает до 5 секунд. */
const TIMEOUT_MS = 20_000;

/** large — главное действие страницы, compact — в шапке. */
export type GuestLook = "large" | "secondary" | "compact";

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
export function GuestButton({ look }: { look: GuestLook }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [entering, setEntering] = useState(false);
  // Переход держит ожидание, пока чат не откроется. По «Назад» кнопка снова обычная.
  const [opening, startOpening] = useTransition();
  const waiting = entering || opening;
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setEntering(true);
    setError(null);
    // Опоздавший вход не мешает: повторное нажатие откроет то же пространство.
    const timeout = new Promise<Entered>((resolve) =>
      setTimeout(() => resolve({ error: FAILED }), TIMEOUT_MS),
    );
    const entered = await Promise.race([enter(), timeout]).catch(() => ({ error: FAILED }));
    setEntering(false);
    if ("error" in entered) {
      setError(entered.error);
      return;
    }
    // Без refresh(): чат ещё не открывали, переход и так берёт его с сервера под новым входом.
    startOpening(() => router.push(entered.path));
  }

  return (
    // Ширину задаёт кнопка: длинное сообщение об ошибке переносится, а не растягивает её.
    <div
      className={cn(
        "flex flex-col gap-3",
        look === "large" && "w-min",
        look === "compact" && "relative",
      )}
    >
      <Button
        variant={look === "secondary" ? "secondary" : "primary"}
        disabled={!hydrated || waiting}
        aria-busy={waiting || undefined}
        onClick={() => void start()}
        // До загрузки скриптов кнопка ещё не нажимается, но выглядит как обычно и не мигает.
        className={cn(
          "w-full disabled:opacity-100!",
          look === "large" && "h-[58px]! px-7.5! text-[17px]!",
          look === "compact" && "h-11! text-[15px]!",
        )}
      >
        {/* Обе подписи в одной ячейке: ширина кнопки в ожидании не меняется. */}
        <span className="grid place-items-center *:col-start-1 *:row-start-1">
          <span aria-hidden={waiting || undefined} className={cn(waiting && "invisible")}>
            {look === "compact" ? "Попробовать" : "Попробовать без регистрации"}
          </span>
          {waiting ? (
            <span className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {WAITING}
            </span>
          ) : null}
        </span>
      </Button>
      {/* Отключённая кнопка теряет фокус, поэтому ожидание объявляется отдельно. */}
      <span role="status" className="sr-only">
        {waiting ? WAITING : null}
      </span>
      {error ? (
        <div className={cn(look === "compact" && "absolute top-14 right-0 w-64")}>
          <FormMessage tone="error">{error}</FormMessage>
        </div>
      ) : null}
    </div>
  );
}
