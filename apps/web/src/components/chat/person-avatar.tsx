"use client";

import { useAvatarUrl } from "@/components/live/live-provider";
import { cn } from "@/components/ui/cn";
import { Initials } from "@/components/ui/initials";
import { initialsOf, personFill } from "./person-tone";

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
  return (
    <span
      aria-hidden="true"
      className={cn(
        "text-ink grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold select-none",
        // Размер по умолчанию не должен спорить с заданным: порядок классов в CSS не гарантирован.
        className?.includes("size-") ? "" : "size-9 text-xs",
        personFill(name),
        className,
      )}
    >
      {url ? (
        // Ссылка подписана на час: оптимизатор изображений её не кэширует.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <Initials text={initialsOf(name)} />
      )}
    </span>
  );
}
