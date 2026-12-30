import type { StaticImageData } from "next/image";
import { cn } from "@/components/ui/cn";
import css from "./landing.module.css";
import { Picture } from "./picture";
import board from "./screens/board.webp";
import boardPhone from "./screens/board-phone.webp";
import chat from "./screens/chat.webp";
import chatPhone from "./screens/chat-phone.webp";
import document from "./screens/document.webp";
import documentPhone from "./screens/document-phone.webp";

/** Настоящий экран приложения. На телефоне показываем его телефонный вид. */
function Screen({
  wide,
  phone,
  alt,
  sizes,
}: {
  wide: StaticImageData;
  phone: StaticImageData;
  alt: string;
  sizes: string;
}) {
  return (
    <Picture
      className={css.screen}
      wide={{ src: wide, sizes }}
      phone={{ src: phone, sizes: "88vw" }}
      phoneMedia="(max-width: 767px)"
      alt={alt}
    />
  );
}

/** Продукт после рассказа: чат на ноутбуке, доска на стене, документ листом бумаги. */
export function Product() {
  return (
    <>
      <section className={cn(css.block, css.chat)}>
        <div className={css.words}>
          <h2>Чат, где у каждого проекта свой канал</h2>
          <p>
            Ответы собраны в ветки, файлы видны в ленте. Личную переписку читают только двое, даже
            владелец её не откроет.
          </p>
        </div>
        <Screen
          wide={chat}
          phone={chatPhone}
          sizes="68vw"
          alt="Чат проекта «Запуск сайта»: под сообщением о письме кнопка «Создать задачу», под другим сообщением отметка «Готово»"
        />
      </section>

      <section className={cn(css.block, css.board)}>
        <div className={css.words}>
          <h2>Та же доска, что на стене</h2>
          <p>
            Перетаскивайте карточки или откройте их списком. Отбор по исполнителю, сроку и метке
            сохраняется в ссылке.
          </p>
        </div>
        <Screen
          wide={board}
          phone={boardPhone}
          sizes="92vw"
          alt="Доска проекта «Запуск сайта» с колонками «К работе», «В работе», «На проверке» и «Готово»"
        />
      </section>

      <section className={cn(css.block, css.document)}>
        <Screen
          wide={document}
          phone={documentPhone}
          sizes="62vw"
          alt="Документ «План запуска» со списком дел до открытия сайта"
        />
        <div className={css.words}>
          <h2>Документ лежит рядом с задачей</h2>
          <p>
            План, список дел, картинки. Если что-то пошло не так, история версий вернёт прежний
            текст.
          </p>
        </div>
      </section>
    </>
  );
}
