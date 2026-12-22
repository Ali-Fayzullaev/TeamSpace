"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useLive, type LiveTable } from "./live-provider";

const DELAY_MS = 300;

/** Перечитывает страницу после изменений в таблицах. Серия событий даёт одно обновление. */
export function LiveRefresh({
  tables,
  column,
  value,
}: {
  tables: readonly LiveTable[];
  /** Необязательное условие на строку, например проект открытой доски. */
  column?: string;
  value?: string;
}) {
  const { listen } = useLive();
  const router = useRouter();
  const watched = tables.join(",");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = listen((event) => {
      if (event.type === "change") {
        if (!watched.split(",").includes(event.table)) return;
        if (column && event.row[column] !== value) return;
      }
      timer ??= setTimeout(() => {
        timer = undefined;
        router.refresh();
      }, DELAY_MS);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [listen, router, watched, column, value]);
  return null;
}
