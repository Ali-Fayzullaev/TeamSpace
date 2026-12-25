"use client";

import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "@teamspace/contracts";
import { ListPlus, RotateCcw, SkipForward } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { personText, PersonAvatar } from "@/components/chat/person-avatar";
import { StatusIcon } from "@/components/tasks/bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import css from "./message-story.module.css";

const TASK = "Добавить адрес доставки в письмо";
const NEIGHBOURS: Record<TaskStatus, [string, string, string]> = {
  todo: ["WEB-8", "Собрать отзывы первых покупателей", "Ева Соколова"],
  in_progress: ["WEB-6", "Сжать фотографии каталога", "Тимур Ахметов"],
  review: ["WEB-7", "Нарисовать пустую корзину", "Ева Соколова"],
  done: ["WEB-9", "Подключить домен", "Тимур Ахметов"],
};
const STATE_CLASS: Record<TaskStatus, string | undefined> = {
  todo: css.todo,
  in_progress: css.doing,
  review: css.review,
  done: css.final,
};

function Card({ code, title, person }: { code: string; title: string; person: string }) {
  return (
    <div
      className={cn(
        css.card,
        "bg-raised shadow-raised flex flex-col justify-between rounded-xl p-3",
      )}
    >
      <p className="line-clamp-3 text-[13px] leading-[18px] font-medium">{title}</p>
      <p className="text-muted tabular flex items-center justify-between text-xs">
        {code}
        <PersonAvatar name={person} className="size-5 text-[9px]" />
      </p>
    </div>
  );
}

/**
 * Идея продукта одним движением: сообщение становится карточкой, карточка доходит до «Готово»,
 * отметка появляется под сообщением. Проигрывается один раз, когда сцена на экране.
 */
export function MessageStory() {
  const stage = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "playing" | "done">("idle");
  const [round, setRound] = useState(0);

  useEffect(() => {
    const element = stage.current;
    if (!element || state !== "idle") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setState("playing");
      },
      { threshold: 0.6 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [state]);

  return (
    <figure className="flex flex-col gap-3">
      <div
        className={cn(
          css.frame,
          "border-border bg-surface overflow-hidden rounded-[var(--radius-modal)] border shadow-[var(--ts-shadow-menu)]",
        )}
      >
        <div
          key={round}
          ref={stage}
          role="img"
          aria-label="Сообщение «В письме о заказе не хватает адреса доставки» становится задачей, проходит доску от «К работе» до «Готово», и отметка «Готово» появляется под сообщением"
          data-state={state}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget.querySelector(`.${css.moving}`))
              setState("done");
          }}
          className={cn(css.stage, "bg-surface text-left")}
        >
          <div className={cn(css.chat, "bg-background flex flex-col justify-center gap-3 p-4")}>
            <div className={cn(css.earlier, "items-start gap-2")}>
              <PersonAvatar name="Ева Соколова" className="size-8 shrink-0 text-[11px]" />
              <div className="bg-surface shadow-raised rounded-2xl rounded-tl-md px-3 py-1.5">
                <p
                  className={cn("text-[13px] leading-5 font-semibold", personText("Ева Соколова"))}
                >
                  Ева Соколова
                </p>
                <p className="text-sm">Первый заказ пришёл!</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <PersonAvatar name="Тимур Ахметов" className="size-8 shrink-0 text-[11px]" />
              <div className="bg-surface shadow-raised min-w-0 rounded-2xl rounded-tl-md px-3 py-1.5">
                <p
                  className={cn("text-[13px] leading-5 font-semibold", personText("Тимур Ахметов"))}
                >
                  Тимур Ахметов
                </p>
                <p className="text-sm">В письме о заказе не хватает адреса доставки.</p>
                <div className={cn(css.slot, "mt-1.5 mb-1 items-center")}>
                  <span
                    className={cn(
                      css.create,
                      "bg-primary text-on-primary flex h-9 w-fit items-center gap-2 rounded-lg px-3 text-[13px] font-medium",
                    )}
                  >
                    <ListPlus className="size-4" />
                    Создать задачу
                  </span>
                  <span
                    className={cn(
                      css.task,
                      "border-border flex h-9 w-fit max-w-full items-center gap-3 rounded-lg border px-2.5 text-xs",
                    )}
                  >
                    <span className="tabular font-semibold">WEB-11</span>
                    <span className={css.states}>
                      {TASK_STATUSES.map((status) => (
                        <span
                          key={status}
                          className={cn(
                            STATE_CLASS[status],
                            "flex items-center gap-1.5 font-medium",
                            status === "done" &&
                              "bg-success-soft text-success -mx-1 w-fit rounded-md px-1.5 py-0.5",
                          )}
                        >
                          <StatusIcon status={status} />
                          {TASK_STATUS_LABELS[status]}
                        </span>
                      ))}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div className={css.track}>
            {TASK_STATUSES.map((status) => {
              const [code, title, person] = NEIGHBOURS[status];
              return (
                <div
                  key={status}
                  className={cn(css.column, "bg-surface-muted shrink-0 rounded-[14px] px-1.5")}
                >
                  <p
                    className={cn(
                      css.head,
                      "flex items-center gap-2 px-1.5 text-[13px] font-semibold whitespace-nowrap",
                    )}
                  >
                    <StatusIcon status={status} />
                    {TASK_STATUS_LABELS[status]}
                  </p>
                  <Card code={code} title={title} person={person} />
                </div>
              );
            })}
            <div className={css.moving}>
              <Card code="WEB-11" title={TASK} person="Тимур Ахметов" />
            </div>
          </div>
        </div>
      </div>
      {/* Движение дольше пяти секунд: его можно закончить сразу. */}
      <Button
        variant="quiet"
        size="sm"
        className="self-center motion-reduce:hidden pointer-coarse:h-11"
        onClick={() => {
          if (state === "done") {
            setRound((value) => value + 1);
            setState("playing");
          } else setState("done");
        }}
      >
        {state === "done" ? (
          <RotateCcw className="size-4" aria-hidden="true" />
        ) : (
          <SkipForward className="size-4" aria-hidden="true" />
        )}
        {state === "done" ? "Повторить" : "Сразу к итогу"}
      </Button>
    </figure>
  );
}
