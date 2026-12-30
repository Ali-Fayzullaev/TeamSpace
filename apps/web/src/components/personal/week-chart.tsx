import { cn } from "@/components/ui/cn";
import { plural } from "@/lib/chat/format";
import type { MyTask } from "@/lib/personal/tasks";
import { formatDueDate, formatWeekday, formatWeekdayShort } from "@/lib/tasks/format";

const NAMES = 3;

/** Столбики недели: высота — число открытых задач со сроком в этот день. Те же задачи есть списком ниже. */
export function WeekChart({
  days,
  today,
  others,
}: {
  days: { day: string; tasks: MyTask[] }[];
  today: string;
  /** Высота остальных частей экрана: на высоком окне столбики немного подрастают. */
  others: number;
}) {
  const top = Math.max(1, ...days.map((item) => item.tasks.length));
  return (
    <ol
      style={{ minHeight: `clamp(168px, 100dvh - ${others}px, 260px)` }}
      className="grid flex-1 grid-cols-7 gap-1.5 sm:gap-3"
    >
      {days.map(({ day, tasks }, index) => {
        const now = day === today;
        const name = now ? "Сегодня" : formatWeekday(day, today);
        const count = tasks.length;
        return (
          <li key={day} className="group relative flex min-w-0 flex-col items-center">
            <span className="sr-only">
              {name}, {formatDueDate(day, today)}:{" "}
              {count === 0 ? "задач нет" : plural(count, "задача", "задачи", "задач")}
            </span>
            <span
              aria-hidden="true"
              className="group-hover:bg-surface-muted border-border flex w-full flex-1 flex-col items-center justify-end gap-1.5 rounded-t-xl border-b transition-colors duration-150"
            >
              <span
                className={cn(
                  "tabular text-[13px] leading-4 font-semibold",
                  count === 0 && "text-muted font-normal",
                )}
              >
                {count}
              </span>
              <span
                style={count > 0 ? { height: `${(count / top) * 76}%` } : undefined}
                className={cn(
                  "w-[min(60%,34px)] rounded-t-md",
                  count === 0 ? "bg-border h-1" : now ? "bg-primary" : "bg-primary/28",
                )}
              />
            </span>
            <span
              aria-hidden="true"
              className={cn(
                "tabular pt-2 text-center text-xs leading-4",
                now ? "font-semibold" : "text-muted",
              )}
            >
              {formatWeekdayShort(day)}
              <span className="block">{Number(day.slice(8))}</span>
            </span>
            {count > 0 ? (
              <span
                aria-hidden="true"
                className={cn(
                  "bg-action text-on-action shadow-menu pointer-events-none absolute bottom-[calc(100%-28px)] z-20 hidden w-max max-w-60 flex-col gap-1 rounded-2xl px-3.5 py-2.5 text-xs leading-4 group-hover:flex",
                  index < 2 ? "left-0" : index > 4 ? "right-0" : "left-1/2 -translate-x-1/2",
                )}
              >
                <span className="text-[13px] font-semibold">
                  {name}: {plural(count, "задача", "задачи", "задач")}
                </span>
                {tasks.slice(0, NAMES).map((task) => (
                  <span key={task.id} className="truncate opacity-80">
                    {task.title}
                  </span>
                ))}
                {count > NAMES ? <span className="opacity-80">и ещё {count - NAMES}</span> : null}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
