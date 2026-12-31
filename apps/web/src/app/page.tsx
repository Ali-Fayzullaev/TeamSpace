import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { GuestEntry } from "@/components/auth/guest-entry";
import { LogoMark } from "@/components/brand/logo";
import css from "@/components/landing/landing.module.css";
import { Checklist, DaySwitch, Finder, LinkedTasks } from "@/components/landing/live";
import { StoryPage } from "@/components/landing/story";
import { BoardWindow, ChatWindow, DocumentWindow, FlyingCard } from "@/components/landing/windows";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { preloadAppFont } from "@/lib/fonts";

export const metadata: Metadata = {
  title: { absolute: "TeamSpace. Сказано. Сделано." },
  description:
    "Чат, доска и документы команды в одном месте. Сообщение становится задачей, а ответ приходит туда, где начали.",
};

/** Полоса браузера на телефоне цвета утреннего неба: страница всегда начинается утром. */
export const viewport: Viewport = { themeColor: "#dfe2f3" };

export default function HomePage() {
  // Окна ждут шрифта, поэтому он загружается вместе с HTML.
  preloadAppFont();

  return (
    <StoryPage>
      <div className={css.sky} aria-hidden="true">
        <i data-sky="day" />
        <i data-sky="sun" />
        <i data-sky="night" />
      </div>

      <header className={css.top}>
        <span className={css.logo} translate="no">
          <LogoMark className="text-brand size-6.5" />
          TeamSpace
        </span>
        <nav aria-label="Вход">
          <Link
            href="/login"
            prefetch={false}
            className={cn(buttonClass("secondary"), "h-11! text-[15px]!", css.login)}
          >
            Войти
          </Link>
          <div className={css.late}>
            <GuestEntry look="compact" />
          </div>
        </nav>
      </header>

      <main>
        <section id="story" className={css.story}>
          <div data-stage="" className={css.stage}>
            <div data-text-of="0" className={cn(css.text, css.hero)}>
              <h1>
                Сказано.
                <br />
                Сделано.
              </h1>
              <p>
                В TeamSpace сообщение из чата становится задачей. Доска и документы команды рядом.
              </p>
              <GuestEntry look="large" />
            </div>

            <div className={css.scene} aria-hidden="true">
              <div data-world="" className={css.world}>
                <ChatWindow />
                <BoardWindow />
                <DocumentWindow />
                <FlyingCard />
              </div>
            </div>

            <div data-text-of="1" className={cn(css.text, css.side)}>
              <h2>Тимур пишет в&nbsp;чат</h2>
              <p>Обычное сообщение. К вечеру о таком легко забыть.</p>
            </div>
            <div data-text-of="2" className={cn(css.text, css.side)}>
              <h2>Сообщение становится задачей</h2>
              <p>Одно нажатие. Копировать текст и открывать другой сервис не нужно.</p>
            </div>
            <div data-text-of="3" className={cn(css.text, css.above)}>
              <h2>Все видят, где она сейчас</h2>
              <p>Карточка идёт по доске, и спрашивать «ну как там?» больше не нужно.</p>
            </div>
            <div data-text-of="4" className={cn(css.text, css.side, css.right)}>
              <h2>Ответ приходит туда, где начали</h2>
              <p>Под тем же сообщением теперь стоит «Готово».</p>
            </div>
            <div data-text-of="5" className={cn(css.text, css.end)}>
              <h2>Сделано.</h2>
              <p>Попробуйте на готовом примере. Почта и пароль не нужны.</p>
              <GuestEntry look="large" />
            </div>
          </div>
        </section>

        <section aria-labelledby="more-title" className={css.more}>
          <h2 id="more-title">Остальное тоже рядом</h2>
          <div className={css.bento}>
            <article className={cn("glass", css.document)}>
              <h3>Документ знает свои задачи</h3>
              <p>Статус в тексте меняется вместе с доской.</p>
              <div className={css.sheet}>
                <h4>Письмо о заказе</h4>
                <p>Покупатель должен сразу видеть, что он купил и куда это приедет.</p>
                <h5>Что в письме</h5>
                <ul className={css.points}>
                  <li>Список покупок с ценами</li>
                  <li>Адрес и день доставки</li>
                  <li>Телефон мастерской для вопросов</li>
                </ul>
                <h5>Связанные задачи</h5>
                <LinkedTasks />
              </div>
            </article>
            <article className={cn("glass", css.half)}>
              <h3>Чек-лист внутри задачи</h3>
              <Checklist />
            </article>
            <article className={cn("glass", css.half)}>
              <h3>Поиск по всему сразу</h3>
              <Finder />
            </article>
            <article className={cn("glass", css.wide)}>
              <h3>Утром светло, вечером темно</h3>
              <p>В приложении тоже есть обе темы.</p>
              <DaySwitch />
            </article>
          </div>
          <div className={cn("glass", css.last)}>
            <div>
              <h2>Войдите как гость</h2>
              <p>
                Внутри уже есть проект с задачами и чатом. Меняйте всё, что хотите: через сутки
                пример удалится.
              </p>
            </div>
            <GuestEntry look="large" />
          </div>
        </section>
      </main>

      <footer className={css.footer}>
        <span>TeamSpace, личный проект</span>
        <a href="https://github.com/Ali-Fayzullaev/TeamSpace">Код на GitHub</a>
      </footer>
    </StoryPage>
  );
}
