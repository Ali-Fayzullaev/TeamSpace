import Image, { type StaticImageData } from "next/image";
import { cn } from "@/components/ui/cn";
import catDay from "./room/cat-day.webp";
import catEvening from "./room/cat-evening.webp";
import lampDay from "./room/lamp-day.webp";
import lampEvening from "./room/lamp-evening.webp";
import tableDay from "./room/table-day.webp";
import tableEvening from "./room/table-evening.webp";

const PICTURES: Record<
  "table" | "cat" | "lamp",
  { day: StaticImageData; evening: StaticImageData }
> = {
  table: { day: tableDay, evening: tableEvening },
  cat: { day: catDay, evening: catEvening },
  lamp: { day: lampDay, evening: lampEvening },
};

/**
 * Уголок комнаты с главной страницы для пустых экранов. Рамка повторяет арку её окон, в тёмной теме
 * в комнате вечер. Скрытая картинка не загружается.
 */
export function RoomPicture({
  name,
  large = false,
  className,
}: {
  name: keyof typeof PICTURES;
  /** Когда кроме картинки на экране почти ничего нет. */
  large?: boolean;
  className?: string;
}) {
  const { day, evening } = PICTURES[name];
  const frame = cn(
    "rounded-t-full rounded-b-2xl border-[7px] border-[#fdf4e6] object-cover shadow-raised dark:border-[#ead9c4]",
    large ? "h-[368px] w-[300px]" : "h-[260px] w-[212px]",
    className,
  );
  const sizes = large ? "300px" : "212px";
  return (
    <>
      <Image src={day} alt="" sizes={sizes} className={cn(frame, "theme-light-only")} />
      <Image src={evening} alt="" sizes={sizes} className={cn(frame, "theme-dark-only")} />
    </>
  );
}
