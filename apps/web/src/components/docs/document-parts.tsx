"use client";

import { DOCUMENT_LIMITS, describeAppError } from "@teamspace/contracts";
import {
  CheckCircle2,
  CircleDot,
  Loader2,
  TableOfContents,
  TriangleAlert,
} from "@/components/ui/icons";
import { useDeferredValue, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { outlineOf, type OutlineItem } from "@/lib/docs/content";
import type { DocumentSaver, SaverState } from "@/lib/docs/saver";

export const useSaverState = (saver: DocumentSaver): SaverState =>
  useSyncExternalStore(saver.subscribe, saver.getState, saver.getState);

const useDraft = (saver: DocumentSaver) =>
  useSyncExternalStore(saver.subscribe, saver.getDraft, saver.getDraft);

export function SaveStatus({
  saver,
  timezone,
  onCompare,
}: {
  saver: DocumentSaver;
  timezone: string;
  onCompare: () => void;
}) {
  const { status, savedAt, error } = useSaverState(saver);
  const time = new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(savedAt));
  const failed = status === "error" || status === "conflict";
  return (
    <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
      <p
        data-status={status}
        className={cn(
          "flex min-w-0 items-center gap-1.5",
          failed ? "text-danger font-medium" : "text-muted",
        )}
      >
        {status === "saved" ? (
          <CheckCircle2 className="text-success size-4 shrink-0" aria-hidden="true" />
        ) : status === "saving" ? (
          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
        ) : status === "dirty" ? (
          <CircleDot className="size-4 shrink-0" aria-hidden="true" />
        ) : (
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
        )}
        {status === "saved" ? `Сохранено: ${time}` : null}
        {status === "saving" ? "Сохраняем…" : null}
        {status === "dirty" ? "Есть несохранённые правки" : null}
        {status === "error" && error ? `Не сохранено. ${describeAppError(error)}` : null}
        {status === "conflict"
          ? "Документ изменили в другом месте. Автосохранение остановлено."
          : null}
      </p>
      {status === "error" ? (
        <Button size="sm" variant="secondary" onClick={() => void saver.flush()}>
          Сохранить ещё раз
        </Button>
      ) : null}
      {status === "conflict" ? (
        <Button size="sm" variant="secondary" onClick={onCompare}>
          Сравнить версии
        </Button>
      ) : null}
      {/* Успешное автосохранение не объявляется: иначе чтение с экрана прерывалось бы постоянно. */}
      <span role="status" className="sr-only">
        {failed ? "Документ не сохранён" : ""}
      </span>
    </div>
  );
}

/** Поле растёт вместе с текстом: длинное название переносится, а не обрезается. */
export function TitleField({
  saver,
  editable,
  onEnter,
}: {
  saver: DocumentSaver;
  editable: boolean;
  onEnter: () => void;
}) {
  const { title } = useDraft(saver);
  const text = "text-[34px] leading-[42px] font-semibold tracking-[-0.02em] break-words";
  if (!editable) return <h1 className={text}>{title}</h1>;
  return (
    <div>
      <h1 className="sr-only">{title}</h1>
      <div className="grid">
        <span
          aria-hidden="true"
          className={cn(text, "invisible whitespace-pre-wrap [grid-area:1/1]")}
        >
          {`${title} `}
        </span>
        <textarea
          rows={1}
          aria-label="Название документа"
          aria-invalid={title.trim() === "" || undefined}
          placeholder="Название документа"
          maxLength={DOCUMENT_LIMITS.titleMax}
          value={title}
          onChange={(event) =>
            saver.change({ title: event.target.value.replace(/\s*\n\s*/g, " ") })
          }
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            onEnter();
          }}
          className={cn(
            text,
            "placeholder:text-muted/60 resize-none overflow-hidden bg-transparent outline-none [grid-area:1/1]",
          )}
        />
      </div>
    </div>
  );
}

function useOutline(saver: DocumentSaver): OutlineItem[] {
  // Содержание не обязано успевать за каждой буквой.
  return outlineOf(useDeferredValue(useDraft(saver).content));
}

const INDENT = ["", "", "pl-3", "pl-6"] as const;

export function OutlinePanel({
  saver,
  onGo,
}: {
  saver: DocumentSaver;
  onGo: (index: number) => void;
}) {
  const items = useOutline(saver);
  if (items.length === 0) return null;
  return (
    <nav aria-label="Содержание" className="flex flex-col gap-1">
      <p className="text-muted px-2.5 pb-1 text-xs font-medium">Содержание</p>
      {items.map((item) => (
        <div key={item.index} className={INDENT[item.level]}>
          <button
            type="button"
            onClick={() => onGo(item.index)}
            className="text-muted hover:bg-surface-muted hover:text-text w-full truncate rounded-lg px-2.5 py-1.5 text-left text-[13px]"
          >
            {item.text}
          </button>
        </div>
      ))}
    </nav>
  );
}

export function OutlineMenu({
  saver,
  onGo,
}: {
  saver: DocumentSaver;
  onGo: (index: number) => void;
}) {
  const items = useOutline(saver);
  if (items.length === 0) return null;
  return (
    <div className="xl:hidden">
      <Menu>
        <MenuTrigger asChild>
          <Button variant="secondary">
            <TableOfContents className="size-4" aria-hidden="true" />
            Содержание
          </Button>
        </MenuTrigger>
        <MenuContent
          label="Содержание"
          align="start"
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <div className="max-h-[50dvh] max-w-[80vw] overflow-y-auto sm:max-w-sm">
            {items.map((item) => (
              <div key={item.index} className={INDENT[item.level]}>
                <MenuItem onSelect={() => onGo(item.index)}>{item.text}</MenuItem>
              </div>
            ))}
          </div>
        </MenuContent>
      </Menu>
    </div>
  );
}
