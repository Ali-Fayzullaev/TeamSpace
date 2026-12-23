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
import { Loader2, Search, SearchX, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Select } from "@/components/ui/select";
import {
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
    <div className="mx-auto flex w-full max-w-[840px] flex-col gap-5">
      <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Поиск</h1>
      <div role="search" className="flex flex-col gap-4">
        <label className="border-border bg-surface field-focus flex h-12 items-center gap-3 rounded-[var(--radius-card)] border px-4">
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
        <div role="group" aria-label="Тип результата" className="flex gap-1 overflow-x-auto">
          {[null, ...SEARCH_TYPES].map((type) => (
            <button
              key={type ?? "all"}
              type="button"
              aria-pressed={filters.type === type}
              onClick={() => patch({ type })}
              className={cn(
                "h-10 shrink-0 rounded-[var(--radius-control)] px-3 text-sm font-medium pointer-coarse:h-11",
                filters.type === type
                  ? "bg-primary-soft text-primary"
                  : "text-muted hover:bg-surface-muted",
              )}
            >
              {type ? SEARCH_TYPE_LABELS[type] : "Всё"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Проект"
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
        {filters.channel ? (
          <button
            type="button"
            onClick={() => patch({ channel: null })}
            className="bg-primary-soft text-primary flex min-h-8 max-w-full items-center gap-2 self-start rounded-lg px-3 text-sm font-medium pointer-coarse:min-h-11"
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
        <p className="text-muted py-10 text-center text-sm">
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
          <div className="border-border bg-surface flex flex-col items-center gap-2 rounded-[var(--radius-card)] border px-6 py-14 text-center">
            <SearchX className="text-muted size-8" aria-hidden="true" />
            <h2 className="mt-2 text-xl font-semibold">Ничего не найдено</h2>
            <p className="text-muted max-w-sm text-sm">
              {filtered
                ? "Попробуйте убрать часть фильтров."
                : "Проверьте запрос или сократите его."}
            </p>
          </div>
        )
      ) : (
        <>
          <ul
            aria-label="Результаты"
            aria-busy={waiting}
            className={cn(
              "border-border bg-surface divide-border divide-y overflow-hidden rounded-[var(--radius-card)] border transition-opacity duration-150",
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
                    <p className="text-muted mt-1 line-clamp-3 text-sm [overflow-wrap:anywhere]">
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
        </>
      )}
    </div>
  );
}
