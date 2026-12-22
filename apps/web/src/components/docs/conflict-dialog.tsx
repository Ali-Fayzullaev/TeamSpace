"use client";

import { describeAppError } from "@teamspace/contracts";
import { useEffect, useState, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { fetchDocument, type ServerDocument } from "@/lib/docs/api";
import type { DocumentDraft } from "@/lib/docs/saver";
import { DocumentPreview } from "./document-editor";

type Props = {
  documentId: string;
  local: DocumentDraft;
  nameOf: (id: string | null) => string;
  formatTime: (iso: string) => string;
  /** Возвращает текст ошибки или null, если копия создана. */
  onSaveCopy: (server: ServerDocument) => Promise<string | null>;
  onAcceptServer: (server: ServerDocument) => void;
  onClose: () => void;
};

export function ConflictDialog({
  documentId,
  local,
  nameOf,
  formatTime,
  onSaveCopy,
  onAcceptServer,
  onClose,
}: Props) {
  const [server, setServer] = useState<ServerDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    fetchDocument(documentId)
      .then((found) => {
        if (!active) return;
        if (found) setServer(found);
        else setError(describeAppError({ code: "NOT_FOUND", detail: null }));
      })
      .catch(() => {
        if (active) setError(describeAppError({ code: "TEMPORARY_FAILURE", detail: null }));
      });
    return () => {
      active = false;
    };
  }, [documentId]);

  async function saveCopy() {
    if (!server) return;
    setPending(true);
    const failure = await onSaveCopy(server);
    setPending(false);
    setError(failure);
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        title="Документ изменили в другом месте"
        description="Ваши правки не потеряны и не записаны поверх чужих. Решите, что с ними сделать."
        className="sm:max-w-[min(1080px,92vw)]"
        footer={
          confirming && server ? (
            <>
              <p className="flex-1 self-center text-sm font-medium">
                Ваши несохранённые правки исчезнут. Открыть свежую версию?
              </p>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Назад
              </Button>
              <Button variant="danger" onClick={() => onAcceptServer(server)}>
                Да, открыть свежую
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" disabled={!server} onClick={() => setConfirming(true)}>
                Открыть свежую версию
              </Button>
              <Button disabled={!server} loading={pending} onClick={() => void saveCopy()}>
                Сохранить мою копию
              </Button>
            </>
          )
        }
      >
        <div className="flex flex-col gap-4">
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Side heading="Ваша версия" note="Не сохранена" title={local.title}>
              <DocumentPreview content={local.content} label="Ваша версия" />
            </Side>
            <Side
              heading="Версия на сервере"
              note={
                server ? `${nameOf(server.authorId)} · ${formatTime(server.savedAt)}` : "Загружаем…"
              }
              title={server?.title ?? ""}
            >
              {server ? (
                <DocumentPreview content={server.content} label="Версия на сервере" />
              ) : null}
            </Side>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Side({
  heading,
  note,
  title,
  children,
}: {
  heading: string;
  note: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={heading}
      className="border-border bg-background min-w-0 rounded-[var(--radius-control)] border"
    >
      <header className="border-border border-b px-4 py-3">
        <h3 className="text-sm font-semibold">{heading}</h3>
        <p className="text-muted text-xs leading-[18px]">{note}</p>
      </header>
      {/* Прокрутка доступна с клавиатуры. */}
      <div tabIndex={0} className="max-h-[42dvh] overflow-y-auto px-4 py-4">
        <p className="mb-3 text-xl leading-7 font-semibold break-words">{title}</p>
        {children}
      </div>
    </section>
  );
}
