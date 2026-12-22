"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { clearDrafts } from "@/lib/chat/drafts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export function SecuritySettings() {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, setPending] = useState<"local" | "others" | null>(null);

  async function signOut(scope: "local" | "others") {
    setPending(scope);
    const { error } = await createSupabaseBrowserClient().auth.signOut({ scope });
    setPending(null);
    if (error) {
      notify({
        tone: "error",
        title: "Не удалось завершить сеансы",
        description: "Проверьте связь и попробуйте ещё раз.",
      });
      return;
    }
    if (scope === "others") {
      notify({ tone: "success", title: "Остальные сеансы завершены" });
      return;
    }
    clearDrafts();
    router.replace("/login");
    router.refresh();
  }

  const row = "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4";
  return (
    <ul className="divide-border -my-4 divide-y">
      <li className={row}>
        <div className="min-w-0">
          <p className="text-sm font-medium">Пароль</p>
          <p className="text-muted text-sm">Новый пароль начнёт действовать сразу.</p>
        </div>
        <Link
          href="/reset-password/new"
          className="border-border bg-surface hover:bg-surface-muted inline-flex h-10 items-center rounded-[var(--radius-control)] border px-4 text-sm font-medium pointer-coarse:h-11"
        >
          Сменить пароль
        </Link>
      </li>
      <li className={row}>
        <div className="min-w-0">
          <p className="text-sm font-medium">Другие устройства</p>
          <p className="text-muted text-sm">
            Завершает все сеансы, кроме этого. Открытые вкладки потеряют доступ в течение часа.
          </p>
        </div>
        <Button
          variant="secondary"
          loading={pending === "others"}
          disabled={pending !== null}
          onClick={() => void signOut("others")}
          className="pointer-coarse:h-11"
        >
          Выйти на других устройствах
        </Button>
      </li>
      <li className={row}>
        <div className="min-w-0">
          <p className="text-sm font-medium">Это устройство</p>
          <p className="text-muted text-sm">Несохранённые черновики будут удалены.</p>
        </div>
        <Button
          variant="secondary"
          loading={pending === "local"}
          disabled={pending !== null}
          onClick={() => void signOut("local")}
          className="pointer-coarse:h-11"
        >
          Выйти на этом устройстве
        </Button>
      </li>
    </ul>
  );
}
