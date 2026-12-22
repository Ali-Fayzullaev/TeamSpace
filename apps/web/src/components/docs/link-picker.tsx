"use client";

import { describeAppError, type AppError } from "@teamspace/contracts";
import { Loader2, Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/auth-shell";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const FAILED: AppError = { code: "TEMPORARY_FAILURE", detail: null };

/** Поиск и выбор объекта для связи. Уже связанные объекты в список не попадают. */
export function LinkPicker<T extends { id: string }>({
  title,
  placeholder,
  linked,
  find,
  row,
  onPick,
  onClose,
}: {
  title: string;
  placeholder: string;
  linked: readonly string[];
  find: (query: string) => Promise<T[]>;
  row: (item: T) => ReactNode;
  onPick: (id: string) => Promise<AppError | null>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [picking, setPicking] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        find(query.trim())
          .then((found) => {
            if (!active) return;
            setItems(found);
            setError(null);
          })
          .catch(() => {
            if (active) setError(FAILED);
          });
      },
      query ? 250 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, find]);

  async function pick(id: string) {
    setPicking(id);
    const failure = await onPick(id);
    setPicking(null);
    if (failure) setError(failure);
    else onClose();
  }

  const visible = items?.filter((item) => !linked.includes(item.id));
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent title={title}>
        <div className="flex flex-col gap-3">
          {error ? <FormMessage tone="error">{describeAppError(error)}</FormMessage> : null}
          <label className="border-border bg-background focus-within:border-primary flex h-10 items-center gap-2 rounded-[var(--radius-control)] border px-3 pointer-coarse:h-11">
            <Search className="text-muted size-4 shrink-0" aria-hidden="true" />
            <input
              autoFocus
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={placeholder}
              placeholder={placeholder}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none pointer-coarse:text-base"
            />
          </label>
          <ul aria-label="Результаты" className="-mx-2 flex max-h-[44dvh] flex-col overflow-y-auto">
            {visible?.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={picking !== null}
                  onClick={() => void pick(item.id)}
                  className="hover:bg-surface-muted flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm disabled:opacity-60 pointer-coarse:min-h-11"
                >
                  {row(item)}
                  {picking === item.id ? (
                    <Loader2
                      className="text-muted ml-auto size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              </li>
            ))}
            {visible?.length === 0 ? (
              <li className="text-muted px-3 py-8 text-center text-sm">
                {query ? "Ничего не найдено" : "Пока нечего связать"}
              </li>
            ) : null}
            {!visible && !error ? (
              <li className="text-muted px-3 py-8 text-center text-sm">Загружаем…</li>
            ) : null}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
