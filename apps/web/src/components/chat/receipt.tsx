import { Check, CheckCheck } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";

/** Одна галочка — отправлено, две — собеседник прочитал. */
export function Receipt({ read }: { read: boolean }) {
  const Icon = read ? CheckCheck : Check;
  return (
    <span
      data-receipt={read ? "read" : "sent"}
      title={read ? "Прочитано" : "Отправлено"}
      className={cn("relative inline-flex shrink-0", read ? "text-primary" : "text-muted")}
    >
      <Icon className="size-4" aria-hidden="true" strokeWidth={1.9} />
      <span className="sr-only">{read ? "Прочитано" : "Отправлено"}</span>
    </span>
  );
}
