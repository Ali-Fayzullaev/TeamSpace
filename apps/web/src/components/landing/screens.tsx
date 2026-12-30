import { getImageProps, type StaticImageData } from "next/image";
import { cn } from "@/components/ui/cn";
import css from "./landing.module.css";
import board from "./screens/board.webp";
import boardPhone from "./screens/board-phone.webp";
import chat from "./screens/chat.webp";
import chatPhone from "./screens/chat-phone.webp";
import document from "./screens/document.webp";
import documentPhone from "./screens/document-phone.webp";

/** Настоящий экран приложения: на телефоне показываем его телефонный вид, а не уменьшенный большой. */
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
  const { props } = getImageProps({ src: wide, alt, sizes });
  const { props: small } = getImageProps({ src: phone, alt, sizes: "92vw" });
  return (
    <picture className={css.screen}>
      <source
        media="(max-width: 767px)"
        srcSet={small.srcSet}
        sizes={small.sizes}
        width={small.width}
        height={small.height}
      />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt и размеры приходят из getImageProps */}
      <img {...props} />
    </picture>
  );
}

function Notes({ items }: { items: readonly [string, string][] }) {
  return (
    <div className={css.notes}>
      {items.map(([title, text]) => (
        <div key={title}>
          <h3>{title}</h3>
          <p>{text}</p>
        </div>
      ))}
    </div>
  );
}

export function Screens() {
  return (
    <section aria-labelledby="screens-title" className={css.screens}>
      <h2 id="screens-title">Всё для ежедневной работы, без десятка вкладок</h2>

      <div className={cn(css.row, css.chat)}>
        <Screen
          wide={chat}
          phone={chatPhone}
          sizes="70vw"
          alt="Чат проекта «Запуск сайта»: под сообщением о письме кнопка «Создать задачу», под другим сообщением отметка «Готово»"
        />
        <Notes
          items={[
            [
              "Каналы и ветки",
              "У каждого проекта свой канал. Ответы собираются в ветки, файлы видны прямо в ленте.",
            ],
            [
              "Личные сообщения",
              "Переписку видят только двое. Владелец пространства прочитать её не может.",
            ],
          ]}
        />
      </div>

      <div className={cn(css.row, css.board)}>
        <Notes
          items={[
            [
              "Доска и список",
              "Перетаскивайте карточки, фильтруйте по исполнителю, сроку и метке. Ссылка сохраняет выборку.",
            ],
            [
              "Поиск по всему",
              "Задачи, сообщения и документы находятся по слову или номеру. Быстрый вызов — Ctrl\u00a0K.",
            ],
          ]}
        />
        <Screen
          wide={board}
          phone={boardPhone}
          sizes="94vw"
          alt="Доска проекта «Запуск сайта» с колонками «К работе», «В работе», «На проверке» и «Готово»"
        />
      </div>

      <div className={cn(css.row, css.document)}>
        <Notes
          items={[
            [
              "Документы",
              "Списки, заголовки и изображения. История версий вернёт текст, если что-то пошло не так.",
            ],
            [
              "Только нужные уведомления",
              "Назначение, упоминание, ответ, срок. Остальное не отвлекает.",
            ],
          ]}
        />
        <Screen
          wide={document}
          phone={documentPhone}
          sizes="70vw"
          alt="Документ «План запуска» со списком дел до открытия сайта"
        />
      </div>
    </section>
  );
}
