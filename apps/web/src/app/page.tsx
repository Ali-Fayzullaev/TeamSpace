import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/components/ui/cn";

const STEPS = [
  [
    "Сообщение становится задачей",
    "Нажмите «Создать задачу» под сообщением и выберите исполнителя. Ссылка на разговор сохранится.",
  ],
  [
    "Условия лежат рядом",
    "Документ, чек-лист и файлы открываются прямо из карточки, искать их по чатам не нужно.",
  ],
  [
    "Итог виден там, где начали",
    "Когда задача готова, отметка появляется под исходным сообщением. Спрашивать «ну как там?» не нужно.",
  ],
] as const;

const BUTTON =
  "inline-flex h-11 items-center justify-center rounded-[var(--radius-control)] px-5 text-sm font-medium transition-colors duration-150";

/** Снимок в теме страницы: скрытый вариант браузер не загружает. */
function Shot({
  name,
  alt,
  width,
  height,
  sizes,
  className,
}: {
  name: "board" | "chat";
  alt: string;
  width: number;
  height: number;
  sizes: string;
  className?: string;
}) {
  return (["light", "dark"] as const).map((theme) => (
    <Image
      key={theme}
      src={`/landing/${name}-${theme}.webp`}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      className={cn(theme === "light" ? "theme-light-only" : "theme-dark-only", className)}
    />
  ));
}

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <header className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between px-4 md:px-8">
        <Logo />
        <nav aria-label="Вход" className="flex items-center gap-1 sm:gap-2">
          <Link
            href="/login"
            prefetch={false}
            className={cn(BUTTON, "text-text hover:bg-surface-muted px-3 sm:px-4")}
          >
            Войти
          </Link>
          <Link
            href="/register"
            prefetch={false}
            className={cn(
              BUTTON,
              "border-border bg-surface hover:border-muted border px-3 max-sm:hidden sm:px-4",
            )}
          >
            Создать аккаунт
          </Link>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col px-4 pb-20 md:px-8">
        <div className="flex max-w-[680px] flex-col items-start pt-10 md:pt-16">
          <h1 className="text-[34px] leading-[40px] font-semibold tracking-[-0.03em] text-balance md:text-[48px] md:leading-[54px]">
            Команда, задачи и документы в одном месте
          </h1>
          <p className="text-muted mt-4 max-w-[560px] text-base leading-6 md:text-lg md:leading-7">
            Превращайте сообщение в задачу, ссылайтесь на документы и видите итог прямо в
            обсуждении.
          </p>
          <div className="mt-7 flex w-full flex-wrap gap-3">
            <Link
              href="/register"
              prefetch={false}
              className={cn(
                BUTTON,
                "bg-primary text-on-primary hover:bg-primary-hover max-sm:w-full",
              )}
            >
              Создать аккаунт
            </Link>
            <Link
              href="/login"
              prefetch={false}
              className={cn(
                BUTTON,
                "border-border bg-surface hover:border-muted border max-sm:w-full",
              )}
            >
              Войти
            </Link>
          </div>
        </div>

        <figure className="relative mt-12 md:mt-16">
          <div className="border-border bg-surface overflow-hidden rounded-[var(--radius-modal)] border shadow-[var(--ts-shadow-menu)] max-md:hidden">
            <Shot
              name="board"
              alt="Доска проекта «Запуск сайта»: задачи в колонках «К работе», «В работе», «На проверке» и «Готово»"
              width={2880}
              height={1800}
              sizes="(min-width: 1200px) 1136px, 95vw"
              className="h-auto w-full"
            />
          </div>
          <div className="border-border bg-surface mx-auto w-full max-w-[320px] overflow-hidden rounded-[28px] border shadow-[var(--ts-shadow-menu)] md:absolute md:right-[-8px] md:bottom-[-48px] md:w-[250px]">
            <Shot
              name="chat"
              alt="Канал проекта на телефоне: дизайнер показывает снимок корзины со скрытой кнопкой"
              width={780}
              height={1688}
              sizes="(min-width: 768px) 250px, 320px"
              className="h-auto w-full"
            />
          </div>
        </figure>

        <section aria-labelledby="how-title" className="mt-20 md:mt-28">
          <h2 id="how-title" className="text-2xl leading-8 font-semibold tracking-[-0.02em]">
            От разговора до результата
          </h2>
          <ol className="mt-6 grid gap-8 md:grid-cols-3">
            {STEPS.map(([title, text]) => (
              <li key={title} className="border-border flex flex-col gap-2 border-t pt-5">
                <h3 className="text-base leading-6 font-semibold">{title}</h3>
                <p className="text-muted text-sm leading-[22px]">{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  );
}
