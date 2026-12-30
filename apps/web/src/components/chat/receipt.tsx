import { Check, CheckCheck } from "lucide-react";
import { cn } from "@/components/ui/cn";

/** Одна галочка — отправлено, две — собеседник прочитал. */
export function Receipt({
  read,
  light = false,
}: {
  read: boolean;
  /** На синей строке выбранного чата. */
  light?: boolean;
}) {
  const Icon = read ? CheckCheck : Check;
  return (
    <span
      data-receipt={read ? "read" : "sent"}
      title={read ? "Прочитано" : "Отправлено"}
      className={cn(
        "relative inline-flex shrink-0",
        light ? "text-white" : read ? "text-primary" : "text-muted",
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" strokeWidth={2.25} />
      <span className="sr-only">{read ? "Прочитано" : "Отправлено"}</span>
    </span>
  );
}
