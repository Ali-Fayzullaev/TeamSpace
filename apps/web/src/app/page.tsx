import {
  Bell,
  FileText,
  Lock,
  MessageSquareReply,
  Search,
  SquareKanban,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/components/ui/cn";
import boardDark from "@/assets/landing/board-dark.webp";
import boardLight from "@/assets/landing/board-light.webp";
import chatDark from "@/assets/landing/chat-dark.webp";
import chatLight from "@/assets/landing/chat-light.webp";

// Импорт добавляет к адресу хеш содержимого: после обновления снимка кэш не отдаст прежний.
const SHOTS = {
  board: { light: boardLight, dark: boardDark },
  chat: { light: chatLight, dark: chatDark },
};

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

const FEATURES: readonly [LucideIcon, string, string][] = [
  [
    SquareKanban,
    "Доска и список",
    "Перетаскивайте карточки, фильтруйте по исполнителю, сроку и метке. Ссылка сохраняет выборку.",
  ],
  [
    MessageSquareReply,
    "Каналы и ветки",
    "У каждого проекта свой канал. Ответы собираются в ветки, файлы видны прямо в ленте.",
  ],
  [
    Lock,
    "Личные сообщения",
    "Переписку видят только двое. Владелец пространства прочитать её не может.",
  ],
  [
    FileText,
    "Документы",
    "Списки, заголовки и изображения. История версий вернёт текст, если что-то пошло не так.",
  ],
  [
    Search,
    "Поиск по всему",
    "Задачи, сообщения и документы находятся по слову или номеру. Быстрый вызов — Ctrl K.",
  ],
  [
    Bell,
    "Только нужные уведомления",
    "Назначение, упоминание, ответ, срок. Остальное не отвлекает.",
  ],
];

const BUTTON =
  "inline-flex h-11 items-center justify-center rounded-[var(--radius-control)] px-5 text-sm font-medium transition-colors duration-150";
const PRIMARY = cn(BUTTON, "bg-primary text-on-primary hover:bg-primary-hover");
const SECONDARY = cn(BUTTON, "border-border bg-surface hover:border-border-strong border");

/** Снимок в теме страницы: скрытый вариант браузер не загружает. */
function Shot({
  name,
  alt,
  sizes,
  className,
}: {
  name: "board" | "chat";
  alt: string;
  sizes: string;
  className?: string;
}) {
  return (["light", "dark"] as const).map((theme) => (
    <Image
      key={theme}
      src={SHOTS[name][theme]}
      alt={alt}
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
            className={cn(SECONDARY, "px-3 max-sm:hidden sm:px-4")}
          >
            Создать аккаунт
          </Link>
        </nav>
      </header>

      <main className="flex w-full flex-1 flex-col">
        <div className="mx-auto w-full max-w-[1200px] px-4 md:px-8">
          <div className="mx-auto flex max-w-[820px] flex-col items-center pt-12 text-center md:pt-20">
            <h1 className="text-[36px] leading-[42px] font-semibold tracking-[-0.035em] text-balance md:text-[60px] md:leading-[64px]">
              Команда, задачи и документы в одном месте
            </h1>
            <p className="text-muted mt-5 max-w-[580px] text-base leading-6 text-pretty md:text-lg md:leading-7">
              Превращайте сообщение в задачу, ссылайтесь на документы и видите итог прямо в
              обсуждении.
            </p>
            <div className="mt-8 flex w-full flex-wrap justify-center gap-3">
              <Link
                href="/register"
                prefetch={false}
                className={cn(PRIMARY, "max-sm:w-full sm:px-6")}
              >
                Создать аккаунт
              </Link>
              <Link href="/login" prefetch={false} className={cn(SECONDARY, "max-sm:w-full")}>
                Войти
              </Link>
            </div>
          </div>

          <figure className="relative mt-12 md:mt-16">
            <div className="border-border bg-surface overflow-hidden rounded-[var(--radius-modal)] border shadow-[var(--ts-shadow-menu)] max-md:hidden">
              <Shot
                name="board"
                alt="Доска проекта «Запуск сайта»: задачи в колонках «К работе», «В работе», «На проверке» и «Готово»"
                sizes="(min-width: 1200px) 1136px, 95vw"
                className="h-auto w-full"
              />
            </div>
            <div className="border-border bg-surface mx-auto w-full max-w-[320px] overflow-hidden rounded-[28px] border shadow-[var(--ts-shadow-menu)] md:absolute md:right-[-8px] md:bottom-[-48px] md:w-[250px]">
              <Shot
                name="chat"
                alt="Канал проекта на телефоне: дизайнер показывает снимок корзины со скрытой кнопкой"
                sizes="(min-width: 768px) 250px, 320px"
                className="h-auto w-full"
              />
            </div>
          </figure>

          <section aria-labelledby="how-title" className="mt-24 md:mt-36">
            <h2
              id="how-title"
              className="text-[28px] leading-9 font-semibold tracking-[-0.025em] md:text-[36px] md:leading-[44px]"
            >
              От разговора до результата
            </h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {STEPS.map(([title, text], index) => (
                <li key={title} className="border-border flex flex-col gap-2 border-t pt-5">
                  <span aria-hidden="true" className="text-primary tabular text-sm font-semibold">
                    {index + 1}
                  </span>
                  <h3 className="text-lg leading-7 font-semibold tracking-[-0.01em]">{title}</h3>
                  <p className="text-muted text-[15px] leading-6">{text}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <section
          aria-labelledby="features-title"
          className="bg-surface border-border mt-20 border-y py-16 md:mt-28 md:py-24"
        >
          <div className="mx-auto w-full max-w-[1200px] px-4 md:px-8">
            <h2
              id="features-title"
              className="max-w-[620px] text-[28px] leading-9 font-semibold tracking-[-0.025em] text-balance md:text-[36px] md:leading-[44px]"
            >
              Всё для ежедневной работы, без десятка вкладок
            </h2>
            <ul className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(([Icon, title, text]) => (
                <li key={title} className="flex flex-col gap-2">
                  <Icon
                    className="text-primary mb-1 size-6"
                    aria-hidden="true"
                    strokeWidth={1.75}
                  />
                  <h3 className="text-base leading-6 font-semibold">{title}</h3>
                  <p className="text-muted text-[15px] leading-6">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          aria-labelledby="start-title"
          className="mx-auto flex w-full max-w-[1200px] flex-col items-center gap-6 px-4 py-16 text-center md:px-8 md:py-24"
        >
          <h2
            id="start-title"
            className="text-[28px] leading-9 font-semibold tracking-[-0.025em] text-balance md:text-[36px] md:leading-[44px]"
          >
            Соберите команду за пару минут
          </h2>
          <p className="text-muted max-w-[480px] text-base leading-6">
            Создайте пространство, отправьте коллегам ссылку и загрузите готовый пример проекта.
          </p>
          <Link href="/register" prefetch={false} className={cn(PRIMARY, "sm:px-6")}>
            Начать
          </Link>
        </section>
      </main>
    </div>
  );
}
