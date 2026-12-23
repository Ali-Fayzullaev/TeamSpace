"use client";

import { useAvatarUrl } from "@/components/live/live-provider";
import { cn } from "@/components/ui/cn";

// Фон непрозрачный: аватары в стопке перекрывают друг друга.
const TONES = [
  "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100",
  "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100",
  "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100",
  "bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-100",
  "bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-100",
  "bg-teal-100 text-teal-800 dark:bg-teal-900 dark:text-teal-100",
  "bg-orange-100 text-orange-900 dark:bg-orange-900 dark:text-orange-100",
  "bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900 dark:text-fuchsia-100",
] as const;

/** Цвет имени в общем чате: тот же оттенок, что у аватара. */
const NAMES = [
  "text-blue-700 dark:text-blue-300",
  "text-emerald-700 dark:text-emerald-300",
  "text-amber-700 dark:text-amber-300",
  "text-rose-700 dark:text-rose-300",
  "text-violet-700 dark:text-violet-300",
  "text-teal-700 dark:text-teal-300",
  "text-orange-700 dark:text-orange-300",
  "text-fuchsia-700 dark:text-fuchsia-300",
] as const;

const toneOf = (name: string) =>
  [...name].reduce((sum, char) => (sum * 31 + (char.codePointAt(0) ?? 0)) >>> 0, 7) % TONES.length;

export const personText = (name: string) => NAMES[toneOf(name)];

/** Буквы рисует CSS: для голосового управления и поиска по странице это картинка, а не подпись кнопки. */
export function Initials({ text }: { text: string }) {
  return <span aria-hidden="true" data-text={text} className="before:content-[attr(data-text)]" />;
}

/** Фото или инициалы. Имя написано рядом, поэтому для чтения с экрана аватар скрыт. */
export function PersonAvatar({
  name,
  userId,
  className,
}: {
  name: string;
  userId?: string | null;
  className?: string;
}) {
  const url = useAvatarUrl(userId);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold select-none",
        // Размер по умолчанию не должен спорить с заданным: порядок классов в CSS не гарантирован.
        className?.includes("size-") ? "" : "size-9 text-xs",
        TONES[toneOf(name)],
        className,
      )}
    >
      {url ? (
        // Ссылка подписана на час: оптимизатор изображений её не кэширует.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <Initials text={initials} />
      )}
    </span>
  );
}
