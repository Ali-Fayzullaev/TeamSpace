"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useLive, type LiveTable } from "./live-provider";

const DELAY_MS = 200;

/**
 * Перечитывает страницу после изменений в таблицах и после восстановления связи.
 * Серия событий даёт одно обновление.
 */
export function LiveRefresh({
  tables = [],
  column,
  value,
}: {
  tables?: readonly LiveTable[];
  /** Необязательное условие на строку, например проект открытой доски. */
  column?: string;
  value?: string;
}) {
  const { listen, signalCount } = useLive();
  const router = useRouter();
  const watched = tables.join(",");
  const seen = useRef<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        router.refresh();
      }, DELAY_MS);
    };
    // Next прячет прежнюю страницу, а не удаляет: за это время данные могли измениться.
    if (seen.current !== null && seen.current !== signalCount()) schedule();
    const stop = listen((event) => {
      if (event.type === "change") {
        if (!watched.split(",").includes(event.table)) return;
        if (column && event.row[column] !== value) return;
      }
      schedule();
    });
    return () => {
      seen.current = signalCount();
      clearTimeout(timer);
      stop();
    };
  }, [listen, signalCount, router, watched, column, value]);
  return null;
}
