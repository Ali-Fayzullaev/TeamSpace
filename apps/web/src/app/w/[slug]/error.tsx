"use client";

import { Button } from "@/components/ui/button";

/** Ошибка раздела: причина без технических подробностей и повтор. */
export default function SectionError({ retry }: { error: Error; retry: () => void }) {
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-[420px] flex-col items-center gap-4 py-16 text-center"
    >
      <h1 className="text-xl font-semibold">Не удалось загрузить раздел</h1>
      <p className="text-muted text-sm">
        Сервис временно недоступен. Проверьте соединение и повторите.
      </p>
      <Button onClick={() => retry()}>Повторить</Button>
    </div>
  );
}
