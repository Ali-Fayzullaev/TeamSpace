"use client";

import { useEffect, useRef, useState } from "react";
import {
  PANELS,
  SMALL,
  applyPanel,
  savePanel,
  snapWidth,
  stepWidth,
  type Panel,
} from "@/lib/panels";
import { cn } from "./cn";

/**
 * Граница панели, за которую её тянут. Лежит внутри самой панели у правого края. Двойной щелчок
 * возвращает обычную ширину, с клавиатуры работают стрелки, Home, End и Enter.
 */
export function Resizer({
  panel,
  label,
  onSmall,
  className,
}: {
  panel: Panel;
  label: string;
  /** Панель сжалась до значков. */
  onSmall?: () => void;
  className?: string;
}) {
  const handle = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; width: number } | null>(null);
  const [width, setWidth] = useState<number>(PANELS[panel].min);
  const [dragging, setDragging] = useState(false);

  const box = () => handle.current?.parentElement ?? null;

  useEffect(() => {
    const element = handle.current?.parentElement;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(Math.round(element.offsetWidth)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function change(next: number | null, done: boolean) {
    applyPanel(panel, next);
    if (next === SMALL) onSmall?.();
    if (!done) return;
    // В небольшом окне панель уже, чем просили: запоминается то, что видно.
    savePanel(panel, next === null ? null : Math.min(next, box()?.offsetWidth ?? next));
  }

  function finish() {
    if (!start.current) return;
    start.current = null;
    setDragging(false);
    document.documentElement.removeAttribute("data-resizing");
    const now = box()?.offsetWidth;
    if (now) change(now, true);
  }

  return (
    <div
      ref={handle}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={SMALL}
      aria-valuemax={PANELS[panel].max}
      tabIndex={0}
      title="Потяните, чтобы изменить ширину. Двойной щелчок вернёт обычную"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const element = box();
        if (!element) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, width: element.offsetWidth };
      }}
      onPointerMove={(event) => {
        if (!start.current) return;
        const shift = event.clientX - start.current.x;
        // Дрожание руки при щелчке ширину не меняет.
        if (!dragging && Math.abs(shift) < 3) return;
        if (!dragging) {
          setDragging(true);
          document.documentElement.setAttribute("data-resizing", "");
        }
        change(snapWidth(panel, start.current.width + shift), false);
      }}
      onPointerUp={() => (dragging ? finish() : (start.current = null))}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onDoubleClick={() => change(null, true)}
      onKeyDown={(event) => {
        const next =
          event.key === "ArrowLeft"
            ? stepWidth(panel, width, -16)
            : event.key === "ArrowRight"
              ? stepWidth(panel, width, 16)
              : event.key === "Home"
                ? SMALL
                : event.key === "End"
                  ? PANELS[panel].max
                  : event.key === "Enter"
                    ? null
                    : undefined;
        if (next === undefined) return;
        event.preventDefault();
        change(next, true);
      }}
      className={cn(
        "group/resizer absolute inset-y-0 -right-1.5 z-10 flex w-3 cursor-col-resize touch-none justify-center outline-none pointer-coarse:-right-2.5 pointer-coarse:w-5",
        className,
      )}
    >
      <span
        className={cn(
          "h-full w-0.5 rounded-full transition-colors duration-150",
          dragging
            ? "bg-primary"
            : "group-hover/resizer:bg-primary/50 group-focus-visible/resizer:bg-primary",
        )}
      />
    </div>
  );
}
