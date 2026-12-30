"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useTheme } from "@/components/theme/theme-provider";
import css from "./landing.module.css";
import { playStory } from "./story-engine";

/**
 * Оболочка главной: оживляет рассказ. Сама разметка приходит с сервера, поэтому заголовок и кнопка
 * видны до загрузки скриптов.
 */
export function StoryPage({ children }: { children: ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  const { resolved } = useTheme();
  const theme = useRef(resolved);
  useLayoutEffect(() => {
    theme.current = resolved;
  }, [resolved]);

  useLayoutEffect(() => {
    const stop = playStory(page.current!);
    return () => {
      stop();
      // Главная всегда начинается утром, остальным страницам возвращаем выбранную тему.
      document.documentElement.dataset.theme = theme.current;
    };
  }, []);

  return (
    <div ref={page} className={css.page} data-warm="">
      {children}
    </div>
  );
}
