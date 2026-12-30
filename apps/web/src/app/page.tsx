import "@fontsource-variable/rubik/wght.css";
import "@/components/landing/rubik.css";
import type { Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import { preload } from "react-dom";
import { GuestEntry } from "@/components/auth/guest-entry";
import { LogoMark } from "@/components/brand/logo";
import css from "@/components/landing/landing.module.css";
import { Product } from "@/components/landing/product";
import cat from "@/components/landing/stills/cat.webp";
import { Story } from "@/components/landing/story";
import { cn } from "@/components/ui/cn";

/** Полоса браузера на телефоне того же цвета, что утреннее небо за комнатой. */
export const viewport: Viewport = { themeColor: "#96cbec" };

/** Rubik остался только здесь, в самом приложении шрифт Inter. */
const FONTS = [
  new URL("@fontsource-variable/rubik/files/rubik-cyrillic-wght-normal.woff2", import.meta.url),
  new URL("@fontsource-variable/rubik/files/rubik-latin-wght-normal.woff2", import.meta.url),
];

export default function HomePage() {
  for (const font of FONTS) {
    preload(font.toString(), { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  }

  return (
    <div data-landing className={css.page}>
      <header className={css.track}>
        <div className={css.top}>
          <span className={css.logo} translate="no">
            <span className={css.mark}>
              <LogoMark className="size-7" />
            </span>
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
        <Story />
        <Product />
        <section aria-labelledby="start-title" className={cn(css.block, css.start)}>
          <div className={css.words}>
            <h2 id="start-title">Заходите, это займёт минуту</h2>
            <p>Откройте готовый пример проекта: он ваш на сутки, почта и пароль не нужны.</p>
            <GuestEntry primary />
          </div>
          <div className={css.cat}>
            <Image src={cat} alt="" sizes="(max-width: 767px) 100vw, 50vw" />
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
