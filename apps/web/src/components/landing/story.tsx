import type { StaticImageData } from "next/image";
import type { ReactNode } from "react";
import { GuestEntry } from "@/components/auth/guest-entry";
import { cn } from "@/components/ui/cn";
import css from "./landing.module.css";
import { Picture } from "./picture";
import board from "./room/screens/board.webp";
import chat from "./room/screens/chat.webp";
import document from "./room/screens/document.webp";
import done from "./stills/done.webp";
import donePhone from "./stills/done-phone.webp";
import message from "./stills/message.webp";
import messagePhone from "./stills/message-phone.webp";
import moving from "./stills/moving.webp";
import movingPhone from "./stills/moving-phone.webp";
import room from "./stills/room.webp";
import roomPhone from "./stills/room-phone.webp";
import task from "./stills/task.webp";
import taskPhone from "./stills/task-phone.webp";
import { StoryMotion } from "./story-motion";

/** Готовый кадр сцены. Виден, только когда живой сцены нет. */
function Still({
  wide,
  phone,
  alt,
}: {
  wide: StaticImageData;
  phone: StaticImageData;
  alt: string;
}) {
  return (
    <Picture
      className={css.still}
      wide={{ src: wide, sizes: "100vw" }}
      phone={{ src: phone, sizes: "100vw" }}
      alt={alt}
    />
  );
}

function Step({
  title,
  className,
  still,
  children,
}: {
  title: string;
  className?: string;
  still: ReactNode;
  children: ReactNode;
}) {
  return (
    <section data-panel className={cn(css.panel, className)}>
      {still}
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    </section>
  );
}

/**
 * Рабочий день в комнате команды: от сообщения до отметки «Готово». Весь текст стоит в разметке, живую
 * сцену под ним включает StoryMotion. Без скриптов, без движения и без видеокарты вместо сцены стоят
 * готовые кадры.
 */
export function Story() {
  return (
    <div id="story" className={css.story}>
      <div data-stage className={css.stage}>
        <Picture
          className={css.poster}
          wide={{ src: room, sizes: "min(160svh, 100vw)" }}
          phone={{ src: roomPhone, sizes: "min(89svh, 143vw)" }}
          alt="Комната команды: трое за столом с ноутбуками, на стене доска задач, на полу спит кот"
          early
        />
        <div data-view className={css.view} />

        <div data-panel className={cn(css.panel, css.hero)}>
          <h1>Вся команда в&nbsp;одной комнате</h1>
          <p>Чат, задачи и документы рядом. Договорённости не теряются.</p>
          <GuestEntry primary />
        </div>
        <Step
          title="Тимур пишет в чат"
          className={css.note}
          still={
            <Still
              wide={message}
              phone={messagePhone}
              alt="Над Тимуром сообщение: в письме о заказе не хватает адреса доставки"
            />
          }
        >
          <p>Одна строчка среди других. К вечеру о таких забывают.</p>
        </Step>
        <Step
          title="Сообщение становится задачей"
          className={css.note}
          still={
            <Still
              wide={task}
              phone={taskPhone}
              alt="На доске в колонке «К работе» новая карточка «Добавить адрес доставки в письмо»"
            />
          }
        >
          <p>Одно нажатие, и оно висит на общей доске.</p>
        </Step>
        <Step
          title="Все видят, где она сейчас"
          className={cn(css.note, css.dusk)}
          still={
            <Still
              wide={moving}
              phone={movingPhone}
              alt="Закат за окном, карточка перешла в колонку «Готово»"
            />
          }
        >
          <p>Спрашивать «ну как там?» не нужно.</p>
        </Step>
        <Step
          title="Ответ приходит туда, где начали"
          className={css.finale}
          still={
            <Still
              wide={done}
              phone={donePhone}
              alt="Вечер, горят лампы. Над Тимуром то же сообщение, под ним отметка «Готово»"
            />
          }
        >
          <p>Отметка «Готово» появляется под тем же сообщением.</p>
          <GuestEntry primary />
        </Step>
      </div>
      <StoryMotion screens={{ chat: chat.src, board: board.src, document: document.src }} />
    </div>
  );
}
