"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleCheck, TriangleAlert } from "@/components/ui/icons";
import { useLive } from "@/components/live/live-provider";
import { plural } from "@/lib/chat/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { formatTimestamp } from "@/lib/tasks/format";

/** Диагностика фоновых заданий для владельца и администраторов (раздел 10.3 ТЗ). */
export function OperatorStatus() {
  const { workspaceId, timezone } = useLive();
  const { data } = useQuery({
    queryKey: ["operator-status", workspaceId],
    queryFn: async () => {
      const { data: rows, error } = await createSupabaseBrowserClient().rpc("operator_status", {
        p_workspace: workspaceId,
      });
      if (error) throw error;
      return rows[0] ?? null;
    },
    refetchInterval: 60_000,
  });
  if (!data) return null;
  const at = (value: string | null) => (value ? formatTimestamp(value, timezone) : "ещё не было");
  const rows = [
    {
      late: data.reminders_late,
      title: data.reminders_late
        ? "Напоминания не запускались больше 15 минут"
        : "Напоминания работают",
      note: `Последний запуск: ${at(data.reminders_at)}`,
    },
    {
      late: data.maintenance_late,
      title: data.maintenance_late ? "Уборка данных задерживается" : "Уборка данных работает",
      note: `Последний запуск: ${at(data.maintenance_at)}`,
    },
    ...(data.stuck_uploads > 0
      ? [
          {
            late: true,
            title: `Зависло: ${plural(data.stuck_uploads, "загрузка", "загрузки", "загрузок")}`,
            note: "Их удалит следующая уборка.",
          },
        ]
      : []),
  ];
  return (
    <section aria-labelledby="operator-title" className="flex flex-col gap-3">
      <h3 id="operator-title" className="text-sm font-semibold">
        Фоновые задания
      </h3>
      <ul className="flex flex-col gap-3">
        {rows.map(({ late, title, note }) => {
          const Icon = late ? TriangleAlert : CircleCheck;
          return (
            <li key={title} className="flex items-start gap-2.5">
              <Icon
                className={`mt-0.5 size-4 shrink-0 ${late ? "text-warning" : "text-success"}`}
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium">{title}</p>
                <p className="text-muted text-xs">{note}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
