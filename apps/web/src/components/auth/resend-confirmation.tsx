"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "./auth-shell";
import { confirmationRedirect } from "./redirects";

const COOLDOWN_SECONDS = 60;

/** Повторная отправка письма. Частоту ограничивает сервер, отсчёт здесь лишь показывает ожидание. */
export function ResendConfirmation({
  email,
  next,
  justSent,
}: {
  email: string;
  next: string;
  justSent: boolean;
}) {
  const [left, setLeft] = useState(justSent ? COOLDOWN_SECONDS : 0);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const waiting = left > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  async function resend() {
    setPending(true);
    const { error } = await createSupabaseBrowserClient().auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: confirmationRedirect(next) },
    });
    setPending(false);
    if (error && error.code !== "over_email_send_rate_limit") {
      setMessage({ tone: "error", text: "Не удалось отправить письмо. Попробуйте позже." });
      return;
    }
    setLeft(COOLDOWN_SECONDS);
    setMessage(
      error
        ? { tone: "error", text: "Письмо уже отправлено. Повторите через минуту." }
        : { tone: "info", text: "Письмо отправлено ещё раз. Проверьте и папку «Спам»." },
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}
      <Button
        variant="secondary"
        className="w-full justify-center"
        loading={pending}
        disabled={waiting}
        onClick={resend}
      >
        {waiting ? `Отправить ещё раз через ${left} с` : "Отправить письмо ещё раз"}
      </Button>
    </div>
  );
}
