import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "@teamspace/contracts";
import type { CSSProperties } from "react";
import { GuestEntry } from "@/components/auth/guest-entry";
import { StatusIcon } from "@/components/tasks/status-icon";
import { cn } from "@/components/ui/cn";
import css from "./landing.module.css";
import { OpeningMotion } from "./opening-motion-lazy";

type Spot = { x: number; y: number; turn: number; size: number };
type Message = {
  from?: string;
  text: string;
  tone: "paper" | "ink" | "alarm" | "pale";
  /** Место в куче: центр в процентах экрана, наклон в градусах, размер. */
  wide: Spot;
  /** Без места на телефоне сообщение там не показывается. */
  phone?: Spot;
  /** Без задачи сообщение остаётся разговором и уходит с доски. */
  task?: { code: string; title: string; who: string; status: TaskStatus; row: number };
};

/** Настоящие сообщения и задачи из гостевого примера. Последнее лежит сверху, за ним идёт рассказ. */
const MESSAGES: readonly Message[] = [
  {
    from: "Ева Соколова",
    text: "Макет главной страницы готов, посмотрите, пожалуйста.",
    tone: "ink",
    wide: { x: 88, y: 62, turn: 8, size: 1.05 },
    phone: { x: 66, y: 72, turn: 7, size: 0.82 },
    task: {
      code: "WEB-1",
      title: "Согласовать макет главной страницы",
      who: "ЕС",
      status: "done",
      row: 0,
    },
  },
  {
    from: "Тимур Ахметов",
    text: "Домен подключён, сайт открывается по новому адресу.",
    tone: "alarm",
    wide: { x: 42, y: 95, turn: 6, size: 1.12 },
    phone: { x: 30, y: 97, turn: -6, size: 0.86 },
    task: { code: "WEB-9", title: "Подключить домен", who: "ТА", status: "done", row: 1 },
  },
  {
    from: "Ева Соколова",
    text: "Бумагу выбрали: плотная матовая, формат А5.",
    tone: "pale",
    wide: { x: 93, y: 76, turn: -12, size: 1.05 },
  },
  {
    text: "Да, напишу им на этой неделе.",
    tone: "ink",
    wide: { x: 48, y: 62, turn: 7, size: 0.74 },
  },
  {
    from: "Ева Соколова",
    text: "Сможете поговорить с типографией о тираже?",
    tone: "paper",
    wide: { x: 81, y: 95, turn: -6, size: 1.08 },
    phone: { x: 76, y: 100, turn: 9, size: 0.8 },
    task: {
      code: "CAT-6",
      title: "Согласовать тираж с типографией",
      who: "ЕС",
      status: "todo",
      row: 1,
    },
  },
  {
    from: "Тимур Ахметов",
    text: "Разворот «Керамика» собран, жду замечаний.",
    tone: "ink",
    wide: { x: 61, y: 93, turn: 4, size: 1.08 },
    task: {
      code: "CAT-5",
      title: "Сверстать разворот «Керамика»",
      who: "ТА",
      status: "review",
      row: 0,
    },
  },
  {
    text: "Беру кнопку на себя, проверю на маленьком экране.",
    tone: "alarm",
    wide: { x: 69, y: 61, turn: -6, size: 0.8 },
  },
  {
    from: "Ева Соколова",
    text: "Проверьте, пожалуйста, цены на развороте.",
    tone: "pale",
    wide: { x: 42, y: 75, turn: -10, size: 1 },
    phone: { x: 24, y: 78, turn: -9, size: 0.76 },
    task: {
      code: "CAT-4",
      title: "Сверить цены с мастерской",
      who: "ЕС",
      status: "in_progress",
      row: 0,
    },
  },
  {
    from: "Ева Соколова",
    text: "На телефоне кнопка оформления заказа скрывается за нижней панелью.",
    tone: "alarm",
    wide: { x: 82, y: 77, turn: 12, size: 1 },
    task: {
      code: "WEB-5",
      title: "Показать кнопку оформления заказа на телефоне",
      who: "ЕС",
      status: "todo",
      row: 0,
    },
  },
  {
    from: "Тимур Ахметов",
    text: "В письме о заказе не хватает адреса доставки.",
    tone: "paper",
    wide: { x: 62, y: 76, turn: -4, size: 1.42 },
    phone: { x: 50, y: 86, turn: -3, size: 1 },
    task: {
      code: "WEB-11",
      title: "Добавить адрес доставки в письмо",
      who: "ТА",
      status: "todo",
      row: 2,
    },
  },
];
const KEY = MESSAGES.length - 1;

function place({ wide, phone = wide }: Message, index: number) {
  return {
    "--x": wide.x,
    "--y": wide.y,
    "--turn": `${wide.turn}deg`,
    "--size": wide.size,
    "--phone-x": phone.x,
    "--phone-y": phone.y,
    "--phone-turn": `${phone.turn}deg`,
    "--phone-size": phone.size,
    "--late": `${index * 55}ms`,
    "--spin": `${((index * 47) % 100) - 50}deg`,
  } as CSSProperties;
}

function Done() {
  return (
    <span className={css.chip}>
      <StatusIcon status="done" className="size-5 text-current" />
      <span>WEB-11</span>
      <b>Готово</b>
    </span>
  );
}

/**
 * Главная сцена: сообщения лежат кучей, при прокрутке встают карточками на доску, одна доходит до
 * «Готово» и возвращается к исходному сообщению. Без скриптов и с выключенным движением на странице
 * остаются первый экран, шаги и итог; живой её делает OpeningMotion.
 */
export function Opening() {
  return (
    <section id="opening" aria-labelledby="opening-title" className={css.scene}>
      <div className={css.stage}>
        <div className={css.sheet} aria-hidden="true">
          {TASK_STATUSES.map((status) => (
            <p key={status} data-column={status} className={css.column}>
              {TASK_STATUS_LABELS[status]}
            </p>
          ))}
          <p data-column="list" className={cn(css.column, css.list)}>
            Список
          </p>
        </div>

        <div data-part="hero" className={css.hero}>
          <h1 id="opening-title">
            От сообщения <br />
            <span>в чате </span>до «Готово»
          </h1>
          <div className={css.lead}>
            <p>
              Чат, задачи и документы команды вместе. Сообщение становится задачей, а её итог виден
              там, где начался разговор.
            </p>
            <GuestEntry primary />
          </div>
        </div>

        <div className={css.pile} aria-hidden="true">
          {MESSAGES.map((message, index) => {
            const { from, text, tone, phone, task } = message;
            return (
              <div
                key={text}
                className={cn(
                  css.fall,
                  !phone && css.wideOnly,
                  task?.code === "CAT-6" && css.spare,
                )}
                style={place(message, index)}
              >
                <div
                  data-item={index === KEY ? "key" : task ? "task" : "talk"}
                  data-status={task?.status}
                  data-row={task?.row}
                  className={cn(css.item, css[tone], !from && css.mine, index === KEY && css.key)}
                >
                  <div data-part="say" className={css.say}>
                    {from ? <b>{from}</b> : null}
                    <p>{text}</p>
                  </div>
                  {task ? (
                    <div data-part="card" className={css.card}>
                      <p>{task.title}</p>
                      <div>
                        {task.code}
                        {(index === KEY ? TASK_STATUSES : [task.status]).map((status) => (
                          <span key={status} data-label={status} className={css.status}>
                            <StatusIcon status={status} className="size-4 text-current" />
                            {TASK_STATUS_LABELS[status]}
                          </span>
                        ))}
                        <i>{task.who}</i>
                      </div>
                    </div>
                  ) : null}
                  {index === KEY ? <Done /> : null}
                </div>
              </div>
            );
          })}
        </div>

        <h2 className="sr-only">Как это работает</h2>
        <ol>
          <li data-part="step" className={css.step}>
            <h3>Сообщение становится задачей</h3>
            <p>
              Нажмите «Создать задачу» под сообщением и выберите исполнителя. Ссылка на разговор
              сохранится.
            </p>
          </li>
          <li data-part="step" className={css.step}>
            <h3>Условия лежат рядом</h3>
            <p>
              Документ, чек-лист и файлы открываются прямо из карточки, искать их по чатам не нужно.
            </p>
          </li>
          <li data-part="finale" className={css.finale}>
            <h3>Итог виден там, где начали</h3>
            <p>
              Когда задача готова, отметка появляется под исходным сообщением. Спрашивать «ну как
              там?» не нужно.
            </p>
            <div data-part="echo" className={css.echo} aria-hidden="true">
              <b>Тимур Ахметов</b>В письме о заказе не хватает адреса доставки.
              <Done />
            </div>
          </li>
        </ol>
      </div>
      <OpeningMotion />
    </section>
  );
}
