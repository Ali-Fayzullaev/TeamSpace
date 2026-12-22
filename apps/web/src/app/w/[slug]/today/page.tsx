import { CalendarDays, CheckCircle2 } from "lucide-react";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { getWorkspaceContext } from "@/lib/data/workspace-context";

export const metadata = { title: "Сегодня" };

// Страница не выводится, если пространство недоступно: отключаем проверку мгновенной навигации.
export const instant = false;

/** Раздел «Сегодня». Пока без данных: показываем реальные нулевые состояния (раздел 3.3 ТЗ). */
export default async function TodayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;

  // «Сегодня» считается по времени пространства, как и сроки задач.
  const today = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: context.workspace.timezone,
  }).format(new Date());

  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-muted flex items-center gap-1.5 text-sm">
          <CalendarDays className="size-4" aria-hidden="true" />
          <span className="inline-block first-letter:uppercase">{today}</span>
        </p>
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Сегодня</h1>
      </header>

      <section
        aria-labelledby="my-tasks-title"
        className="border-border bg-surface rounded-[var(--radius-card)] border"
      >
        <div className="border-border flex items-center justify-between border-b px-5 py-3.5">
          <h2 id="my-tasks-title" className="text-base font-semibold">
            Мои задачи на сегодня
          </h2>
          <span className="text-muted tabular text-sm">0</span>
        </div>
        <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <span className="bg-success-soft text-success grid size-10 place-items-center rounded-full">
            <CheckCircle2 className="size-5" aria-hidden="true" />
          </span>
          <p className="mt-2 text-sm font-medium">На сегодня задач нет</p>
          <p className="text-muted max-w-xs text-sm">
            Задачи со сроком на сегодня появятся здесь. Личный список доступен в разделе «Мои
            задачи».
          </p>
        </div>
      </section>
    </div>
  );
}
