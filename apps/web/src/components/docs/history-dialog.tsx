"use client";

import { DOCUMENT_LIMITS, describeAppError } from "@teamspace/contracts";
import type { JSONContent } from "@tiptap/core";
import { useEffect, useState } from "react";
import { FormMessage } from "@/components/auth/auth-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { fetchVersionContent, fetchVersions, type VersionRow } from "@/lib/docs/api";
import { DocumentPreview } from "./document-editor";

const FAILED = describeAppError({ code: "TEMPORARY_FAILURE", detail: null });

export function HistoryDialog({
  documentId,
  revision,
  editable,
  nameOf,
  formatTime,
  onRestore,
  onClose,
}: {
  documentId: string;
  revision: number;
  editable: boolean;
  nameOf: (id: string | null) => string;
  formatTime: (iso: string) => string;
  /** Возвращает текст ошибки или null, если версия восстановлена. */
  onRestore: (versionId: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<VersionRow[] | null>(null);
  const [selected, setSelected] = useState<VersionRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    fetchVersions(documentId)
      .then((rows) => {
        if (!active) return;
        setVersions(rows);
        setSelected(rows[0] ?? null);
      })
      .catch(() => {
        if (active) setError(FAILED);
      });
    return () => {
      active = false;
    };
  }, [documentId]);

  async function restore() {
    if (!selected) return;
    setPending(true);
    const failure = await onRestore(selected.id);
    setPending(false);
    setError(failure);
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        title="История версий"
        description={`Хранятся последние ${DOCUMENT_LIMITS.versions} версий. Ctrl+S сохраняет версию сразу.`}
        className="sm:max-w-[min(1000px,92vw)]"
        footer={
          editable && selected && selected.revision !== revision ? (
            <Button loading={pending} onClick={() => void restore()}>
              Восстановить эту версию
            </Button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-4">
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
            <ol
              aria-label="Версии"
              className="flex max-h-[24dvh] flex-col gap-1 overflow-y-auto md:max-h-[52dvh]"
            >
              {versions?.map((version) => (
                <li key={version.id}>
                  <button
                    type="button"
                    aria-pressed={selected?.id === version.id}
                    onClick={() => setSelected(version)}
                    className={cn(
                      "w-full rounded-lg px-3 py-2 text-left text-sm",
                      selected?.id === version.id ? "bg-primary-soft" : "hover:bg-surface-muted",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2 font-medium">
                      {formatTime(version.created_at)}
                      {version.revision === revision ? <Badge tone="success">Текущая</Badge> : null}
                    </span>
                    <span className="text-muted block truncate text-xs leading-[18px]">
                      Редакция {version.revision} · {nameOf(version.author_id)}
                    </span>
                  </button>
                </li>
              ))}
              {versions || error ? null : (
                <li className="text-muted px-3 py-2 text-sm">Загружаем…</li>
              )}
            </ol>
            {selected ? <VersionPreview key={selected.id} version={selected} /> : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function VersionPreview({ version }: { version: VersionRow }) {
  const [content, setContent] = useState<JSONContent | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    fetchVersionContent(version.id)
      .then((value) => {
        if (active) setContent(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [version.id]);
  return (
    <section
      aria-label="Просмотр версии"
      tabIndex={0}
      className="border-border bg-background max-h-[52dvh] min-h-40 overflow-y-auto rounded-[var(--radius-control)] border px-5 py-4"
    >
      <p className="mb-3 text-xl leading-7 font-semibold break-words">{version.title}</p>
      {failed ? <p className="text-danger text-sm">{FAILED}</p> : null}
      {content ? <DocumentPreview content={content} label="Содержимое версии" /> : null}
    </section>
  );
}
