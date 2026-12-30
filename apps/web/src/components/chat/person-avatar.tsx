"use client";

import { useAvatarUrl } from "@/components/live/live-provider";
import { cn } from "@/components/ui/cn";

// Цвета свитеров и предметов из комнаты. Фон непрозрачный: аватары в стопке перекрывают друг друга.
const TONES = [
  "bg-[#b5dcf5]",
  "bg-[#b4e4d0]",
  "bg-[#f8cd63]",
  "bg-[#f9b39f]",
  "bg-[#bccbfb]",
  "bg-[#a9d6af]",
  "bg-[#ffcba6]",
  "bg-[#dac6ee]",
] as const;

/** Цвет имени в общем чате: тот же оттенок, что у аватара. */
const NAMES = [
  "text-[#1d5f93] dark:text-[#b5dcf5]",
  "text-[#1a6d50] dark:text-[#b4e4d0]",
  "text-[#855300] dark:text-[#f8cd63]",
  "text-[#b0341d] dark:text-[#f9b39f]",
  "text-[#2a4bc4] dark:text-[#bccbfb]",
  "text-[#2c6b3c] dark:text-[#a9d6af]",
  "text-[#9a4a1d] dark:text-[#ffcba6]",
  "text-[#6c3f92] dark:text-[#dac6ee]",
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
        "text-ink grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold select-none",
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
