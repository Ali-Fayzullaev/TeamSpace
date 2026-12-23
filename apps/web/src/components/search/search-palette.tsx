"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { SEARCH_LIMITS, describeAppError, normalizeDbError } from "@teamspace/contracts";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Loader2, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { PeerAvatar, useOpenDirect } from "@/components/chat/direct";
import { useLive } from "@/components/live/live-provider";
import { WORKSPACE_NAV } from "@/components/shell/nav-items";
import { cn } from "@/components/ui/cn";
import { isSearchable, resultHref, searchWorkspace } from "@/lib/search/api";
import { ResultIcon, Snippet, resultPlace, resultTitle } from "./result-parts";
import { useDebounced } from "./use-debounced";

const PALETTE_LIMIT = 8;

const PEOPLE_LIMIT = 4;

type Item = {
  key: string;
  href?: string;
  run?: () => void;
  icon: ReactNode;
  title: string;
  note?: ReactNode;
};

/** Быстрый поиск: стрелки двигают выделение, Enter открывает, Escape закрывает. */
export function SearchPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Trigger asChild>
        <button
          type="button"
          aria-keyshortcuts="Control+K Meta+K"
          className="border-border bg-surface text-muted hover:border-primary/40 flex h-10 min-w-0 items-center gap-2 rounded-[var(--radius-control)] border px-3 text-sm max-sm:w-10 max-sm:justify-center max-sm:px-0 sm:w-[240px] pointer-coarse:h-11 pointer-coarse:max-sm:w-11"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate text-left max-sm:sr-only">Поиск</span>
          <kbd className="border-border tabular hidden rounded border px-1.5 text-xs sm:inline">
            Ctrl K
          </kbd>
        </button>
      </RadixDialog.Trigger>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bg-overlay animate-fade-in fixed inset-0 z-40" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className="border-border bg-surface text-text shadow-menu animate-fade-in fixed inset-x-3 top-3 z-50 mx-auto flex max-h-[min(560px,calc(100dvh-1.5rem))] max-w-[600px] flex-col overflow-hidden rounded-[var(--radius-modal)] border focus:outline-none sm:top-[12vh] sm:max-h-[min(560px,76vh)]"
        >
          <RadixDialog.Title className="sr-only">Поиск по пространству</RadixDialog.Title>
          <PaletteBody onClose={() => onOpenChange(false)} />
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const { workspaceId, slug, nameOf, members, userId } = useLive();
  const { open: openDirect } = useOpenDirect();
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const text = query.trim();
  const settled = useDebounced(text, SEARCH_LIMITS.debounceMs);
  const searchable = isSearchable(text);

  // Ключ содержит текст запроса, поэтому ответ на прежний запрос не попадёт в новую выдачу.
  const search = useQuery({
    queryKey: ["search", workspaceId, "palette", settled],
    queryFn: ({ signal }) =>
      searchWorkspace(workspaceId, settled, { limit: PALETTE_LIMIT, signal }),
    enabled: isSearchable(settled),
    gcTime: 60_000,
  });
  const waiting = searchable && (settled !== text || search.isFetching);
  const results = searchable && settled === text ? (search.data ?? []) : [];

  const needle = text.toLocaleLowerCase("ru");
  const sections: Item[] = WORKSPACE_NAV.filter((item) =>
    item.label.toLocaleLowerCase("ru").includes(needle),
  ).map((item) => ({
    key: item.key,
    href: `/w/${slug}/${item.segment}`,
    icon: <item.icon className="text-muted size-4 shrink-0" aria-hidden="true" />,
    title: item.label,
  }));
  const found: Item[] = results.map((result) => ({
    key: result.id,
    href: resultHref(slug, result),
    icon: <ResultIcon result={result} />,
    title: resultTitle(result, nameOf),
    note: (
      <>
        {resultPlace(result, nameOf)}
        {result.snippet ? (
          <>
            {" · "}
            <Snippet text={result.snippet} />
          </>
        ) : null}
      </>
    ),
  }));
  // Имя открывает личную переписку. Без запроса список людей только мешал бы разделам.
  const people: Item[] = needle
    ? members
        .filter(
          (member) =>
            member.user_id !== userId &&
            member.display_name.toLocaleLowerCase("ru").includes(needle),
        )
        .slice(0, PEOPLE_LIMIT)
        .map((member) => ({
          key: member.user_id,
          run: () => void openDirect(member.user_id),
          icon: (
            <PeerAvatar
              name={member.display_name}
              userId={member.user_id}
              className="size-5 text-[9px]"
            />
          ),
          title: member.display_name,
          note: "Личное сообщение",
        }))
    : [];
  const more: Item[] =
    searchable && !waiting && found.length > 0
      ? [
          {
            key: "all",
            href: `/w/${slug}/search?q=${encodeURIComponent(text)}`,
            icon: <ArrowRight className="text-muted size-4 shrink-0" aria-hidden="true" />,
            title: "Все результаты и фильтры",
          },
        ]
      : [];
  const groups = [
    { title: "Люди", items: people },
    { title: "Найдено", items: [...found, ...more] },
    { title: "Разделы", items: sections },
  ].filter((group) => group.items.length > 0);
  const items = groups.flatMap((group) => group.items);
  const current = Math.min(selected, items.length - 1);
  const optionId = (index: number) => `${listId}-${index}`;

  useEffect(() => {
    list.current?.querySelector("[aria-selected='true']")?.scrollIntoView({ block: "nearest" });
  }, [current]);

  function open(item: Item | undefined) {
    if (!item) return;
    onClose();
    if (item.href) router.push(item.href);
    else item.run?.();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setSelected((current + step + items.length) % items.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      // Пока идёт поиск, выделение может сместиться. Люди известны сразу и стоят первыми.
      const item = items[current];
      if (!waiting || item?.run) open(item);
    }
  }

  let index = -1;
  return (
    <>
      <div className="border-border flex items-center gap-3 border-b px-4">
        {waiting ? (
          <Loader2 className="text-muted size-5 shrink-0 animate-spin" aria-hidden="true" />
        ) : (
          <Search className="text-muted size-5 shrink-0" aria-hidden="true" />
        )}
        <input
          autoFocus
          role="combobox"
          aria-label="Поиск по пространству"
          aria-expanded={items.length > 0}
          aria-controls={listId}
          aria-activedescendant={items.length > 0 ? optionId(current) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          maxLength={SEARCH_LIMITS.queryMax}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Задача, сообщение, документ или раздел"
          className="placeholder:text-muted h-14 min-w-0 flex-1 bg-transparent text-base outline-none"
        />
        <RadixDialog.Close className="border-border text-muted hover:text-text rounded border px-1.5 text-xs leading-6 pointer-coarse:min-h-11 pointer-coarse:px-3">
          Esc
        </RadixDialog.Close>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <ul ref={list} id={listId} role="listbox" aria-label="Результаты поиска">
          {groups.map((group) => (
            <li key={group.title} role="presentation">
              <p className="text-muted px-3 pt-2 pb-1 text-xs font-medium" aria-hidden="true">
                {group.title}
              </p>
              <ul role="group" aria-label={group.title}>
                {group.items.map((item) => {
                  index += 1;
                  const position = index;
                  return (
                    <li
                      key={item.key}
                      id={optionId(position)}
                      role="option"
                      aria-selected={position === current}
                      onPointerMove={() => setSelected(position)}
                      onClick={() => open(item)}
                      className={cn(
                        "flex min-h-10 cursor-default items-center gap-3 rounded-lg px-3 py-2 pointer-coarse:min-h-11",
                        position === current && "bg-primary-soft",
                      )}
                    >
                      {item.icon}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{item.title}</span>
                        {item.note ? (
                          <span className="text-muted block truncate text-xs leading-[18px]">
                            {item.note}
                          </span>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
        <div role="status" className="text-muted px-3 text-center text-sm">
          {search.isError && searchable && !waiting ? (
            <span className="text-danger block py-6">
              {describeAppError(normalizeDbError(search.error))}
            </span>
          ) : searchable && !waiting && found.length === 0 && people.length === 0 ? (
            <span className="block py-6">По запросу «{text}» ничего не найдено</span>
          ) : null}
        </div>
      </div>
      <p className="border-border text-muted flex gap-4 border-t px-4 py-2 text-xs max-sm:hidden">
        <span>↑↓ выбрать</span>
        <span>Enter открыть</span>
        <span>Esc закрыть</span>
      </p>
    </>
  );
}
