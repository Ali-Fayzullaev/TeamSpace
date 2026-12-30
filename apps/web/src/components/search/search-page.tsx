"use client";

import {
  SEARCH_LIMITS,
  SEARCH_TYPES,
  SEARCH_TYPE_LABELS,
  describeAppError,
  normalizeDbError,
  type Json,
} from "@teamspace/contracts";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Loader2, Search, X } from "@/components/ui/icons";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState, PageHeader, PANEL, TabBar, tabClass } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import {
  NO_FILTERS,
  isSearchable,
  resultHref,
  searchWorkspace,
  type SearchFilters,
  type SearchResult,
} from "@/lib/search/api";
import { formatTimestamp } from "@/lib/tasks/format";
import { ResultIcon, Snippet, resultPlace, resultTitle } from "./result-parts";
import { useDebounced } from "./use-debounced";

type Props = {
  query: string;
  filters: SearchFilters;
  projects: { id: string; key: string; name: string; archived: boolean }[];
  channel: { name: string; direct: boolean } | null;
};

function addressOf(slug: string, query: string, filters: SearchFilters): string {
  const search = new URLSearchParams();
  if (query) search.set("q", query);
  for (const [key, value] of Object.entries(filters)) if (value) search.set(key, value);
  const tail = search.toString();
  return `/w/${slug}/search${tail ? `?${tail}` : ""}`;
}

/** Полная выдача с фильтрами. Запрос и фильтры живут в адресе, ссылка повторяет результат. */
export function SearchPage({ query: initial, filters: initialFilters, projects, channel }: Props) {
  const { workspaceId, slug, members, nameOf, timezone } = useLive();
  const [query, setQuery] = useState(initial);
  const [filters, setFilters] = useState(initialFilters);
  const text = query.trim();
  const settled = useDebounced(text, SEARCH_LIMITS.debounceMs);

  useEffect(() => {
    const address = addressOf(slug, settled, filters);
    if (address !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, "", address);
    }
  }, [slug, settled, filters]);

  const search = useInfiniteQuery({
    queryKey: ["search", workspaceId, "page", settled, filters],
    queryFn: ({ pageParam, signal }) =>
      searchWorkspace(workspaceId, settled, { filters, cursor: pageParam, signal }),
    initialPageParam: null as Json,
    getNextPageParam: (page) =>
      page.length === SEARCH_LIMITS.page ? (page.at(-1)?.cursor ?? null) : null,
    enabled: isSearchable(settled),
  });
  const searchable = isSearchable(text);
  const waiting = searchable && (settled !== text || search.isPending);
  const results = [
    ...new Map(
      search.data?.pages.flat().map((item): [string, SearchResult] => [item.id, item]),
    ).values(),
  ];
  const filtered = Object.values(filters).some(Boolean);
  const patch = (next: Partial<SearchFilters>) =>
    setFilters((current) => ({ ...current, ...next }));

  return (
    <div data-bare="" className="flex w-full flex-1 flex-col gap-3.5">
      <PageHeader title="Поиск" />
      <div role="search" className="flex flex-col gap-3.5">
        <label className="glass field-focus flex h-13 items-center gap-3 rounded-full px-5">
          {waiting ? (
            <Loader2 className="text-muted size-5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Search className="text-muted size-5 shrink-0" aria-hidden="true" />
          )}
          <span className="sr-only">Поисковый запрос</span>
          <input
            type="search"
            autoFocus
            value={query}
            maxLength={SEARCH_LIMITS.queryMax}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Номер задачи, слово или фраза"
            className="placeholder:text-muted min-w-0 flex-1 bg-transparent text-base outline-none"
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabBar as="div" label="Тип результата">
            {[null, ...SEARCH_TYPES].map((type) => (
              <button
                key={type ?? "all"}
                type="button"
                aria-pressed={filters.type === type}
                onClick={() => patch({ type })}
                className={tabClass(filters.type === type)}
              >
                {type ? SEARCH_TYPE_LABELS[type] : "Всё"}
              </button>
            ))}
          </TabBar>
          <div className="grid flex-1 grid-cols-2 gap-2 max-sm:basis-full sm:max-w-[360px] [&_select]:h-11 [&_select]:rounded-full [&_select]:pl-4">
            <Select
              label="Проект"
              hideLabel
              value={filters.project ?? ""}
              onChange={(event) => patch({ project: event.target.value || null })}
            >
              <option value="">Все проекты</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.key} · {project.name}
                  {project.archived ? " (архив)" : ""}
                </option>
              ))}
            </Select>
            <Select
              label="Автор"
              hideLabel
              value={filters.author ?? ""}
              onChange={(event) => patch({ author: event.target.value || null })}
            >
              <option value="">Все авторы</option>
              {members.map((member) => (
                <option key={member.user_id} value={member.user_id}>
                  {member.display_name}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {filters.channel ? (
          <button
            type="button"
            onClick={() => patch({ channel: null })}
            className="bg-primary-soft text-primary flex min-h-8 max-w-full items-center gap-2 self-start rounded-full px-3.5 text-sm font-medium pointer-coarse:min-h-11"
          >
            <span className="truncate">
              {channel
                ? `${channel.direct ? "Переписка" : "Канал"}: ${channel.name}`
                : "Чат недоступен"}
            </span>
            <X className="size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">Убрать фильтр по чату</span>
          </button>
        ) : null}
      </div>

      <p role="status" className="sr-only">
        {searchable && !waiting && !search.isError
          ? results.length === 0
            ? "Ничего не найдено"
            : `Показано результатов: ${results.length}`
          : ""}
      </p>

      {!searchable ? (
        <p className="glass text-muted rounded-[var(--radius-panel)] px-5 py-10 text-center text-sm">
          Введите не меньше двух символов. Можно искать по номеру, например WEB-24.
        </p>
      ) : search.isError && results.length === 0 ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-danger text-sm">{describeAppError(normalizeDbError(search.error))}</p>
          <Button variant="secondary" onClick={() => void search.refetch()}>
            Повторить
          </Button>
        </div>
      ) : results.length === 0 ? (
        waiting ? (
          <div className="h-40" aria-busy="true" />
        ) : (
          <EmptyState
            panel
            picture="lamp"
            title="Ничего не найдено"
            action={
              filtered ? (
                <Button variant="secondary" onClick={() => setFilters(NO_FILTERS)}>
                  Сбросить фильтры
                </Button>
              ) : null
            }
          >
            {filtered ? "Попробуйте убрать часть фильтров." : "Проверьте запрос или сократите его."}
          </EmptyState>
        )
      ) : (
        <div className={`${PANEL} gap-4`}>
          <ul
            aria-label="Результаты"
            aria-busy={waiting}
            className={cn(
              "bg-card divide-border divide-y overflow-hidden rounded-[var(--radius-card)] transition-opacity duration-150",
              waiting && "opacity-60",
            )}
          >
            {results.map((result) => (
              <li
                key={result.id}
                className="hover:bg-surface-muted/60 relative flex items-start gap-3 px-5 py-3.5"
              >
                <span className="flex h-[22px] items-center">
                  <ResultIcon result={result} />
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={resultHref(slug, result)}
                    className="block text-sm leading-[22px] font-medium break-words after:absolute after:inset-0"
                  >
                    {resultTitle(result, nameOf)}
                  </Link>
                  <p className="text-muted text-xs leading-[18px]">
                    {resultPlace(result, nameOf)} · {formatTimestamp(result.updatedAt, timezone)}
                  </p>
                  {result.snippet ? (
                    <p className="text-muted mt-1 line-clamp-3 max-w-[760px] text-sm [overflow-wrap:anywhere]">
                      <Snippet text={result.snippet} />
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {search.hasNextPage ? (
            <Button
              variant="secondary"
              className="self-center"
              loading={search.isFetchingNextPage}
              onClick={() => void search.fetchNextPage()}
            >
              Показать ещё
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
