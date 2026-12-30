import Image, { type StaticImageData } from "next/image";
import { cn } from "@/components/ui/cn";
import catDay from "./room/cat-day.webp";
import catEvening from "./room/cat-evening.webp";
import doorDay from "./room/door-day.webp";
import doorEvening from "./room/door-evening.webp";
import lampDay from "./room/lamp-day.webp";
import lampEvening from "./room/lamp-evening.webp";
import tableDay from "./room/table-day.webp";
import tableEvening from "./room/table-evening.webp";

export type RoomCorner = "table" | "cat" | "lamp";

const PICTURES: Record<RoomCorner, { day: StaticImageData; evening: StaticImageData }> = {
  table: { day: tableDay, evening: tableEvening },
  cat: { day: catDay, evening: catEvening },
  lamp: { day: lampDay, evening: lampEvening },
};

const SIZES = {
  small: { box: "h-[148px] w-[120px]", width: "120px" },
  medium: { box: "h-[260px] w-[212px]", width: "212px" },
  /** Занимает всё место, которое ему дали: у родителя должны быть размер и relative. */
  fluid: { box: "absolute inset-0 size-full", width: "620px" },
  large: { box: "h-[368px] w-[300px]", width: "300px" },
} as const;

/**
 * Уголок комнаты с главной страницы для пустых экранов. Скруглён как панели, в тёмной теме
 * в комнате вечер. Скрытая картинка не загружается.
 */
export function RoomPicture({
  name,
  size = "medium",
  className,
}: {
  name: RoomCorner;
  /** large — когда кроме картинки на экране почти ничего нет, small — внутри блока. */
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const { day, evening } = PICTURES[name];
  const frame = cn(
    "border-glass-line shrink-0 rounded-[22px] border object-cover",
    SIZES[size].box,
    className,
  );
  return (
    <>
      <Image src={day} alt="" sizes={SIZES[size].width} className={cn(frame, "theme-light-only")} />
      <Image
        src={evening}
        alt=""
        sizes={SIZES[size].width}
        className={cn(frame, "theme-dark-only")}
      />
    </>
  );
}

/** Комната для страниц входа: большая справа, на телефоне полосой над формой. */
export function RoomDoor({ className, sizes }: { className?: string; sizes: string }) {
  const frame = cn("object-cover", className);
  return (
    <>
      <Image src={doorDay} alt="" sizes={sizes} className={cn(frame, "theme-light-only")} />
      <Image src={doorEvening} alt="" sizes={sizes} className={cn(frame, "theme-dark-only")} />
    </>
  );
}
