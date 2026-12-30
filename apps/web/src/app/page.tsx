import type { Viewport } from "next";
import Link from "next/link";
import { preload } from "react-dom";
import "@fontsource-variable/sofia-sans-extra-condensed/wght.css";
import { GuestEntry } from "@/components/auth/guest-entry";
import { LogoMark } from "@/components/brand/logo";
import css from "@/components/landing/landing.module.css";
import { Opening } from "@/components/landing/opening";
import { Screens } from "@/components/landing/screens";

/** Главная всегда жёлтая: полоса браузера на телефоне того же цвета, что и страница. */
export const viewport: Viewport = { themeColor: "#ffd21e" };

/** Заголовок первого экрана набран этим шрифтом, поэтому он грузится сразу. */
const HEADLINE_FONTS = [
  new URL(
    "@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-cyrillic-wght-normal.woff2",
    import.meta.url,
  ),
  new URL(
    "@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2",
    import.meta.url,
  ),
];

export default function HomePage() {
  for (const font of HEADLINE_FONTS) {
    preload(font.toString(), { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  }

  return (
    <div className={css.page}>
      <header className={css.track}>
        <div id="landing-top" className={css.top}>
          <span className={css.logo}>
            <LogoMark className="size-7 md:size-8" />
            TeamSpace
          </span>
          <nav aria-label="Вход">
            <Link href="/login" prefetch={false}>
              Войти
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <Opening />
        <Screens />
        <section aria-labelledby="start-title" className={css.start}>
          <h2 id="start-title">Посмотрите сами, это займёт минуту</h2>
          <div>
            <p>Откройте готовый пример проекта: он ваш на сутки, почта и пароль не нужны.</p>
            <GuestEntry primary />
          </div>
        </section>
      </main>

      <footer className={css.footer}>
        <p>Личный проект, Ali Fayzullaev</p>
        <a href="https://github.com/Ali-Fayzullaev/TeamSpace">Код на GitHub</a>
      </footer>
    </div>
  );
}
