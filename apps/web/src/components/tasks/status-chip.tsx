import { TASK_STATUS_LABELS, type TaskStatus } from "@teamspace/contracts";
import { Check } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import { StatusIcon } from "./status-icon";
import { STATUS_MARK } from "./status-mark";

/** Отметка статуса, как под сообщением в чате. Здесь она только показывает, не меняет. */
export function StatusChip({ status, className }: { status: TaskStatus; className?: string }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full font-semibold whitespace-nowrap",
        STATUS_MARK[status],
        className ?? "h-7 px-2.5 text-xs",
      )}
    >
      {status === "done" ? (
        <Check className="size-3.5" aria-hidden="true" strokeWidth={3.25} />
      ) : (
        <StatusIcon status={status} className="size-3.5! text-current!" />
      )}
      {TASK_STATUS_LABELS[status]}
    </span>
  );
}
