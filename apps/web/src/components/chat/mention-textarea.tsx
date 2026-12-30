"use client";

import { CHAT_LIMITS } from "@teamspace/contracts";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/components/ui/cn";
import { useChat } from "./chat-provider";

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & {
  value: string;
  channelId: string;
  onValue: (value: string) => void;
  onSubmit: () => void;
  /** Человек, выбранный из списка: нужен, если имена совпадают. */
  onChoose: (name: string, id: string) => void;
};

/** Поле ввода с подсказкой упоминаний после «@». */
export function MentionTextarea({
  value,
  channelId,
  onValue,
  onSubmit,
  onChoose,
  onKeyDown,
  className,
  ...rest
}: Props) {
  const { audienceOf } = useChat();
  const field = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [query, setQuery] = useState<{ start: number; text: string } | null>(null);
  const [active, setActive] = useState(0);
  const caret = useRef<number | null>(null);

  // Сразу вместе с новым текстом: если ждать кадра, курсор прыгнет посреди уже набранного слова.
  useLayoutEffect(() => {
    if (caret.current === null) return;
    field.current?.focus();
    field.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  const needle = query?.text.toLocaleLowerCase("ru") ?? "";
  const options = query
    ? audienceOf(channelId)
        .filter((member) => member.display_name.toLocaleLowerCase("ru").includes(needle))
        .slice(0, 6)
    : [];
  const open = options.length > 0;

  function track(element: HTMLTextAreaElement) {
    const before = element.value.slice(0, element.selectionStart);
    const match = /(?:^|[\s(])@([^\s@]*)$/.exec(before);
    setQuery(
      match ? { start: before.length - (match[1]?.length ?? 0) - 1, text: match[1] ?? "" } : null,
    );
    setActive(0);
  }

  function choose(index: number) {
    const member = options[index];
    if (!member || !query) return;
    const head = `${value.slice(0, query.start)}@${member.display_name} `;
    caret.current = head.length;
    onChoose(member.display_name, member.user_id);
    onValue(head + value.slice(query.start + 1 + query.text.length));
    setQuery(null);
  }

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Во время ввода через IME клавиша подтверждения относится к словарю, а не к форме.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (open) {
      const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (step) {
        event.preventDefault();
        setActive((active + step + options.length) % options.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        choose(active);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setQuery(null);
        return;
      }
    }
    // На телефоне Enter переносит строку, отправка — отдельной кнопкой.
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !window.matchMedia("(pointer: coarse)").matches
    ) {
      event.preventDefault();
      onSubmit();
      return;
    }
    onKeyDown?.(event);
  }

  return (
    <div className="relative">
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Упомянуть участника"
          className="border-border bg-surface shadow-menu absolute bottom-full left-0 z-20 mb-2 w-[260px] max-w-full rounded-[var(--radius-card)] border p-1.5"
        >
          {options.map((member, index) => (
            <li
              key={member.user_id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // Нажатие не должно уводить фокус из поля ввода.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(index);
              }}
              className={cn(
                "cursor-default truncate rounded-lg px-2.5 py-1.5 text-sm pointer-coarse:py-2.5",
                index === active && "bg-surface-muted",
              )}
            >
              {member.display_name}
            </li>
          ))}
        </ul>
      ) : null}
      <textarea
        ref={field}
        value={value}
        maxLength={CHAT_LIMITS.messageMax}
        rows={1}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onChange={(event) => {
          onValue(event.target.value);
          track(event.target);
        }}
        onBlur={() => setQuery(null)}
        onKeyDown={handleKey}
        // 16 px на телефоне: иначе iOS увеличивает страницу при фокусе.
        className={cn(
          "placeholder:text-muted/80 block field-sizing-content max-h-[200px] min-h-9 w-full resize-none bg-transparent px-2 py-[7px] text-[15px] leading-[22px] outline-none pointer-coarse:min-h-11 pointer-coarse:py-[11px] pointer-coarse:text-base",
          className,
        )}
        {...rest}
      />
    </div>
  );
}
