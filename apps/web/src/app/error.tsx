"use client";

import { Button } from "@/components/ui/button";

/** Сбой загрузки страницы: без технических подробностей, с повтором. */
export default function PageError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div role="alert" className="flex max-w-[420px] flex-col items-center gap-4 text-center">
        <h1 className="text-xl font-semibold">Не удалось загрузить страницу</h1>
        <p className="text-muted text-sm">
          Сервис временно недоступен. Проверьте соединение и повторите.
        </p>
        <Button onClick={() => retry()}>Повторить</Button>
      </div>
    </main>
  );
}
