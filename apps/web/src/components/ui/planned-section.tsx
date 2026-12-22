import Link from "next/link";
import { Clock } from "lucide-react";

/**
 * Заглушка раздела, который появится на другом этапе (раздел 11 ТЗ).
 * Не имитирует функциональность: только сообщает, когда раздел будет готов.
 */
export function PlannedSection({
  title,
  stage,
  description,
  workspaceSlug,
}: {
  title: string;
  stage: string;
  description: string;
  workspaceSlug: string;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">{title}</h1>
      <section className="border-border bg-surface flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-dashed px-6 py-14 text-center">
        <span className="bg-primary-soft text-primary grid size-10 place-items-center rounded-full">
          <Clock className="size-5" aria-hidden="true" />
        </span>
        <p className="text-sm font-medium">Раздел появится на этапе «{stage}»</p>
        <p className="text-muted max-w-md text-sm">{description}</p>
        <Link
          href={`/w/${workspaceSlug}/today`}
          className="border-border hover:bg-surface-muted mt-2 inline-flex h-9 items-center rounded-[var(--radius-control)] border px-3 text-sm font-medium"
        >
          Вернуться к сегодняшнему дню
        </Link>
      </section>
    </div>
  );
}
