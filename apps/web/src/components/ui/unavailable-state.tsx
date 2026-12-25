import Link from "next/link";
import { Lock } from "lucide-react";
import { Logo } from "@/components/brand/logo";

/**
 * Нейтральный ответ для недоступного или чужого объекта (раздел 3.2 ТЗ). Не раскрывает название.
 * standalone — отдельная страница со своей шапкой; иначе блок внутри оболочки пространства.
 */
export function UnavailableState({ standalone = false }: { standalone?: boolean }) {
  const content = (
    <div className="flex max-w-sm flex-col items-center text-center">
      <span className="bg-surface-muted text-muted grid size-12 place-items-center rounded-full">
        <Lock className="size-5" aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-xl leading-7 font-semibold">Материал недоступен</h1>
      <p className="text-muted mt-2 text-sm">
        Ссылка устарела, материал удалён или у вас нет доступа к этому пространству.
      </p>
      <Link
        href="/"
        prefetch={false}
        className="bg-primary text-on-primary hover:bg-primary-hover mt-6 inline-flex h-10 items-center rounded-[var(--radius-control)] px-4 text-sm font-medium pointer-coarse:h-11"
      >
        На главную
      </Link>
    </div>
  );
  if (!standalone) return <div className="grid min-h-[60vh] place-items-center">{content}</div>;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center px-4 md:px-8">
        <Link
          href="/"
          prefetch={false}
          aria-label="TeamSpace, на главную"
          className="inline-flex items-center pointer-coarse:min-h-11"
        >
          <Logo />
        </Link>
      </header>
      <main className="grid flex-1 place-items-center px-4 pb-16">{content}</main>
    </div>
  );
}
