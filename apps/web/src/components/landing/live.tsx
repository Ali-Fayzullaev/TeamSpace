"use client";

import { TASK_STATUSES, TASK_STATUS_LABELS } from "@teamspace/contracts";
import { useState, useSyncExternalStore } from "react";
import { StatusChip } from "@/components/tasks/status-chip";
import { cn } from "@/components/ui/cn";
import { CheckCircle2, FileText, MessageSquare, Moon, Search, Sun } from "@/components/ui/icons";
import css from "./landing.module.css";
import { time } from "./time";

/* Живые блоки под рассказом. Данные примерные, нажатия никуда не сохраняются. */

const LINKED = [
  { id: "WEB-3", title: "Проверить письмо о заказе", status: 2 },
  { id: "WEB-4", title: "Добавить адрес доставки", status: 3 },
  { id: "WEB-8", title: "Собрать отзывы", status: 0 },
];

/** Связанные задачи документа: нажатие меняет статус по кругу. */
export function LinkedTasks() {
  const [now, setNow] = useState(() => LINKED.map((task) => task.status));
  return (
    <ul>
      {LINKED.map(({ id, title }, i) => {
        const status = TASK_STATUSES[now[i]!]!;
        return (
          <li key={id}>
            <button
              type="button"
              className={css.linked}
              aria-label={`${title}. Статус: ${TASK_STATUS_LABELS[status]}. Нажмите, чтобы сменить`}
              onClick={() =>
                setNow(
                  now.map((value, k) => (k === i ? (value + 1) % TASK_STATUSES.length : value)),
                )
              }
            >
              <i>{id}</i>
              <b>{title}</b>
              <StatusChip status={status} className="h-8 px-3 text-[14px] transition-colors" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const STEPS = ["Адрес в письме", "Проверка на телефоне", "Письмо без картинок", "Ответ покупателю"];

export function Checklist() {
  const [done, setDone] = useState([true, true, false, false]);
  const count = done.filter(Boolean).length;
  return (
    <>
      <ul className={css.checklist}>
        {STEPS.map((step, i) => (
          <li key={step}>
            <label>
              <input
                type="checkbox"
                checked={done[i]}
                onChange={() => setDone(done.map((value, k) => (k === i ? !value : value)))}
              />
              <span className={cn(done[i] && "text-muted")}>{step}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className={css.bar} aria-hidden="true">
        <i style={{ transform: `scaleX(${count / STEPS.length})` }} />
      </div>
      <p role="status">
        {count === STEPS.length ? "Всё сделано" : `Сделано ${count} из ${STEPS.length}`}
      </p>
    </>
  );
}

const FOUND = [
  { icon: CheckCircle2, text: "Добавить адрес доставки в письмо", kind: "Задача" },
  { icon: MessageSquare, text: "В письме о заказе не хватает адреса", kind: "Сообщение" },
  { icon: FileText, text: "План запуска", kind: "Документ" },
  { icon: CheckCircle2, text: "Сжать фотографии каталога", kind: "Задача" },
  { icon: FileText, text: "Письмо о заказе", kind: "Документ" },
  { icon: MessageSquare, text: "Макет главной готов, посмотрите", kind: "Сообщение" },
];

export function Finder() {
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const found = FOUND.filter(({ text }) => text.toLowerCase().includes(words)).slice(0, 3);
  return (
    <>
      <label className={css.field}>
        <Search className="size-5 shrink-0" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Например, адрес"
          aria-label="Поиск по примеру"
          autoComplete="off"
        />
      </label>
      <ul className={css.found} aria-live="polite">
        {found.map(({ icon: Icon, text, kind }) => (
          <li key={text}>
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            {text}
            <small>{kind}</small>
          </li>
        ))}
        {found.length === 0 ? <li>Ничего не нашлось. Попробуйте «адрес» или «письмо».</li> : null}
      </ul>
    </>
  );
}

export function DaySwitch() {
  const night = useSyncExternalStore(time.subscribe, time.isNight, () => false);
  return (
    <div className={css.switch} role="group" aria-label="Время суток на странице">
      <button type="button" aria-pressed={!night} onClick={() => time.choose("day")}>
        <Sun className="size-5" aria-hidden="true" />
        Утро
      </button>
      <button type="button" aria-pressed={night} onClick={() => time.choose("night")}>
        <Moon className="size-5" aria-hidden="true" />
        Вечер
      </button>
    </div>
  );
}
