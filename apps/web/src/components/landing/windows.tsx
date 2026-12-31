import type { TaskPriority, TaskStatus } from "@teamspace/contracts";
import { TASK_STATUSES, TASK_STATUS_LABELS } from "@teamspace/contracts";
import type { ReactNode } from "react";
import { initialsOf, personFill, personText } from "@/components/chat/person-tone";
import { ProjectTile } from "@/components/projects/color";
import { StatusChip } from "@/components/tasks/status-chip";
import { PriorityIcon, StatusIcon } from "@/components/tasks/status-icon";
import { cn } from "@/components/ui/cn";
import {
  CalendarDays,
  ChevronRight,
  FileText,
  MoreHorizontal,
  Paperclip,
  Plus,
  Search,
  SendHorizontal,
} from "@/components/ui/icons";
import { Initials } from "@/components/ui/initials";
import css from "./windows.module.css";

/*
 * Окна рассказа: чат, доска и документ. Собраны из деталей приложения, данные примерные и
 * с базой не связаны. Имена в data-part знает story-engine.ts.
 */

const TIMUR = "Тимур Ахметов";
const EVA = "Ева Соколова";
const MARINA = "Марина Волкова";
const SAID = "В письме о заказе не хватает адреса доставки.";
const TASK = "Добавить адрес доставки в письмо";

function Face({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        "text-ink grid shrink-0 place-items-center rounded-full font-semibold",
        css.face,
        personFill(name),
        className,
      )}
    >
      <Initials text={initialsOf(name)} />
    </span>
  );
}

function Bubble({
  name,
  time,
  text,
  part,
  children,
}: {
  /** Без имени это своё сообщение. */
  name?: string;
  time: string;
  text: string;
  part?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn(css.message, !name && css.own)}>
      {name ? <Face name={name} /> : null}
      <div
        data-part={part}
        className={cn(css.bubble, name ? "bg-card" : "ink", children && css.hanging)}
      >
        {name ? <em className={personText(name)}>{name}</em> : null}
        <p>
          {text}
          <small>{time}</small>
        </p>
        {children}
      </div>
    </div>
  );
}

function LinkedTask({ id, title }: { id: string; title: string }) {
  return (
    <span className={css.linked}>
      <i>{id}</i>
      {title}
    </span>
  );
}

const CHIP = "h-8 px-3 text-[14px]";

/** still — готовая сцена без движения: ответ уже пришёл. */
export function ChatWindow({ still = false }: { still?: boolean }) {
  return (
    <div
      className={cn(css.window, css.chat, still && css.still)}
      data-window={still ? undefined : "chat"}
    >
      <div className={css.chatHead}>
        <ProjectTile projectKey="WEB" color="blue" className="size-10 text-base" />
        <div>
          <strong>Запуск сайта</strong>
          <span>3 участника, все в сети</span>
        </div>
        <Search className="text-muted size-5" />
        <MoreHorizontal className="text-muted size-5" />
      </div>
      <div className={css.feed}>
        <Bubble name={TIMUR} time="9:02" text="Доброе утро! Открываемся в понедельник." />
        <Bubble name={EVA} time="9:14" text="Макет главной готов, посмотрите, пожалуйста.">
          <LinkedTask id="WEB-1" title="Согласовать макет главной" />
          <StatusChip status="done" className={cn(css.chip, CHIP)} />
        </Bubble>
        <Bubble time="9:20" text="Отлично, беру тексты на себя." />
        <div className={css.turn}>
          <Bubble name={TIMUR} time="9:41" text={SAID} part="said">
            <div className={css.grow} data-part="grow">
              <div>
                <LinkedTask id="WEB-4" title={TASK} />
              </div>
            </div>
            {still ? null : (
              <div className={css.grow} data-part="ask">
                <div>
                  <span data-part="make" className={cn(css.make, "bg-action text-on-action")}>
                    <Plus className="size-4.5" />
                    Создать задачу
                  </span>
                </div>
              </div>
            )}
            <span data-part="back" data-status="done" className={css.back}>
              {TASK_STATUSES.map((status) => (
                <StatusChip key={status} status={status} className={CHIP} />
              ))}
            </span>
          </Bubble>
          {still ? null : (
            <div data-part="dots" className={cn(css.dots, "bg-card")}>
              <i />
              <i />
              <i />
            </div>
          )}
        </div>
        <div className={cn(css.grow, css.thanks)} data-part="thanks">
          <div>
            <Bubble name={EVA} time="18:05" text="Адрес на месте, спасибо!" />
          </div>
        </div>
      </div>
      <div className={css.composer}>
        <Paperclip className="size-5" />
        <span>Сообщение</span>
        <SendHorizontal className="size-5" />
      </div>
      {still ? null : (
        <svg data-part="hand" className={css.hand} viewBox="0 0 24 24">
          <path
            d="M5 3.2 19.4 11l-6.2 1.9-3 5.9z"
            fill="#16171b"
            stroke="#fff"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
}

type Card = { id: string; title: string; due: string; name: string; priority: TaskPriority };

function CardBody({ id, title, due, name, priority }: Card) {
  return (
    <>
      <span className={css.key}>
        <PriorityIcon priority={priority} />
        {id}
      </span>
      <p>{title}</p>
      <span className={css.meta}>
        <CalendarDays className="size-4" />
        {due}
        <Face name={name} />
      </span>
    </>
  );
}

const BOARD: Record<TaskStatus, Card[]> = {
  todo: [
    {
      id: "WEB-8",
      title: "Собрать отзывы первых покупателей",
      due: "3 янв.",
      name: MARINA,
      priority: "normal",
    },
  ],
  in_progress: [
    {
      id: "WEB-6",
      title: "Сжать фотографии каталога",
      due: "1 янв.",
      name: TIMUR,
      priority: "low",
    },
  ],
  review: [
    { id: "WEB-2", title: "Проверить форму оплаты", due: "31 дек.", name: EVA, priority: "high" },
  ],
  done: [
    {
      id: "WEB-1",
      title: "Согласовать макет главной",
      due: "28 дек.",
      name: MARINA,
      priority: "normal",
    },
    { id: "WEB-9", title: "Подключить домен", due: "29 дек.", name: TIMUR, priority: "high" },
  ],
};

export function BoardWindow() {
  return (
    <div className={cn(css.window, css.board)} data-window="board">
      <div className={css.boardHead}>
        <ProjectTile projectKey="WEB" color="blue" className="size-10 text-base" />
        <strong>Запуск сайта</strong>
        <span className={css.tabs}>
          <i className="bg-raised text-text shadow-raised">Доска</i>
          <i>Список</i>
          <i>Документы</i>
        </span>
        <span className={css.people}>
          <Face name={EVA} />
          <Face name={TIMUR} />
          <Face name={MARINA} />
        </span>
      </div>
      <div className={css.columns}>
        {TASK_STATUSES.map((status) => (
          <div key={status} className={css.column} data-column={BOARD[status].length}>
            <div className={css.columnHead}>
              <StatusIcon status={status} />
              {TASK_STATUS_LABELS[status]}
              <span data-count="">{BOARD[status].length}</span>
              <i>
                <Plus className="size-4" />
              </i>
            </div>
            <div data-slot="" />
            {BOARD[status].map((card) => (
              <div key={card.id} data-card="" className={cn(css.card, "bg-card")}>
                <CardBody {...card} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DocumentWindow() {
  return (
    <div className={cn(css.window, css.document)} data-window="doc">
      <div className={css.path}>
        <FileText className="size-4.5" />
        Документы
        <ChevronRight className="size-3.5" />
        <strong>План запуска</strong>
      </div>
      <div className={css.sheet}>
        <h3>План запуска</h3>
        <p>Открываемся в понедельник. Доставку считаем по городу.</p>
        <h4>До запуска</h4>
        <ul>
          <li data-done="">Макет главной</li>
          <li data-done="">Домен</li>
          <li>Письмо о заказе</li>
          <li>Отзывы покупателей</li>
        </ul>
        <h4>После запуска</h4>
        <p>Собираем вопросы покупателей в общем чате.</p>
      </div>
    </div>
  );
}

/** Карточка, которая проходит весь путь: поднимается сообщением, ложится на доску задачей. */
export function FlyingCard() {
  return (
    <div className={css.fly} data-part="fly" data-theme="light">
      <div className={css.flySaid} data-part="fly-said">
        <em className="text-[#2a4bc4]">{TIMUR}</em>
        <p>{SAID}</p>
      </div>
      <div className={cn(css.card, css.flyCard)} data-part="fly-card">
        <CardBody id="WEB-4" title={TASK} due="30 дек." name={TIMUR} priority="high" />
      </div>
      <StatusIcon status="done" className={css.tick} />
    </div>
  );
}
