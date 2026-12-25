"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { THEME_LABELS, THEME_PREFERENCES, type ThemePreference } from "./constants";
import { useTheme } from "./theme-provider";
import { cn } from "@/components/ui/cn";

const ICONS: Record<ThemePreference, typeof Sun> = { system: Monitor, light: Sun, dark: Moon };

/** Переключатель темы из трёх вариантов с группой radio для клавиатуры и вспомогательных технологий. */
export function ThemeSwitcher() {
  const { preference, setPreference } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label="Тема оформления"
      className="border-border bg-surface inline-flex rounded-[var(--radius-control)] border p-1"
    >
      {THEME_PREFERENCES.map((option) => {
        const Icon = ICONS[option];
        const checked = preference === option;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => setPreference(option)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 pointer-coarse:h-11",
              checked ? "bg-primary-soft text-primary" : "text-muted hover:text-text",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {THEME_LABELS[option]}
          </button>
        );
      })}
    </div>
  );
}
