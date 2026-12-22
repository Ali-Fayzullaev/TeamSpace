"use client";

import { useAvatarUrl } from "@/components/live/live-provider";
import { cn } from "@/components/ui/cn";

const TONES = [
  "bg-primary-soft text-primary",
  "bg-success-soft text-success",
  "bg-warning-soft text-warning",
  "bg-danger-soft text-danger",
] as const;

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
  const hash = [...name].reduce((sum, char) => sum + (char.codePointAt(0) ?? 0), 0);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-9 shrink-0 place-items-center overflow-hidden rounded-full text-xs font-semibold select-none",
        TONES[hash % TONES.length],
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
