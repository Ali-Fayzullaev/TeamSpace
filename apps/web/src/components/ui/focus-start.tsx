"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Начало обхода клавишей Tab после перехода. Прошлая страница остаётся в документе скрытой вместе с
 * полем, где был фокус, и Safari дальше него не идёт. Если видимого фокуса нет, начинаем с верха.
 */
export function FocusStart() {
  const pathname = usePathname();
  useEffect(() => {
    const { activeElement, body } = document;
    if (activeElement && activeElement !== body && activeElement.checkVisibility()) return;
    body.tabIndex = -1;
    body.focus({ preventScroll: true });
    body.removeAttribute("tabindex");
  }, [pathname]);
  return null;
}
