"use client";

import {
  CHAT_LIMITS,
  FILE_ACCEPT,
  describeAppError,
  normalizeDbError,
  type AppError,
} from "@teamspace/contracts";
import { Paperclip, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Attachment } from "@/components/chat/attachment";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { uploadFile } from "@/lib/chat/api";
import type { AttachmentView } from "@/lib/chat/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Upload = { key: string; name: string; share: number };

export function TaskFiles({
  taskId,
  files,
  canWrite,
}: {
  taskId: string;
  files: AttachmentView[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const controller = useRef(new AbortController());
  const [uploads, setUploads] = useState<Upload[]>([]);

  useEffect(() => {
    const current = new AbortController();
    controller.current = current;
    return () => current.abort();
  }, []);

  const fail = (title: string, error: AppError) =>
    notify({ tone: "error", title, description: describeAppError(error) });

  async function upload(file: File) {
    if (file.size > CHAT_LIMITS.fileBytesMax) {
      fail(`Не загружено: ${file.name}`, { code: "TOO_LARGE", detail: "file_size" });
      return;
    }
    const key = crypto.randomUUID();
    setUploads((current) => [...current, { key, name: file.name, share: 0 }]);
    const result = await uploadFile(
      { kind: "task", id: taskId },
      file,
      controller.current.signal,
      (share) =>
        setUploads((current) =>
          current.map((item) => (item.key === key ? { ...item, share } : item)),
        ),
    );
    setUploads((current) => current.filter((item) => item.key !== key));
    if ("error" in result) fail(`Не загружено: ${file.name}`, result.error);
    if ("file" in result) router.refresh();
  }

  async function remove(file: AttachmentView) {
    const { error } = await createSupabaseBrowserClient().rpc("remove_task_attachment", {
      p_attachment: file.id,
    });
    if (error) fail("Файл не удалён", normalizeDbError(error));
    router.refresh();
  }

  return (
    <section
      aria-labelledby="files-title"
      className="border-border bg-surface flex flex-col gap-3 rounded-[var(--radius-card)] border p-5"
    >
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id="files-title" className="text-base font-semibold">
          Вложения
        </h2>
        {canWrite ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              className="pointer-coarse:h-11"
              onClick={() => picker.current?.click()}
            >
              <Paperclip className="size-3.5" aria-hidden="true" />
              Прикрепить
            </Button>
            <input
              ref={picker}
              type="file"
              multiple
              accept={FILE_ACCEPT}
              aria-label="Выбрать файлы для задачи"
              tabIndex={-1}
              className="sr-only"
              onChange={(event) => {
                for (const file of event.target.files ?? []) void upload(file);
                event.target.value = "";
              }}
            />
          </>
        ) : null}
      </div>
      {files.length === 0 && uploads.length === 0 ? (
        <p className="text-muted text-sm">PNG, JPEG, WebP или PDF до 10 МБ.</p>
      ) : (
        <ul className="flex flex-wrap items-start gap-3">
          {files.map((file) => (
            <li key={file.id} className="flex max-w-full min-w-0 items-start gap-1">
              <Attachment file={file} />
              {canWrite ? (
                <button
                  type="button"
                  aria-label={`Удалить файл ${file.name}`}
                  title="Удалить файл"
                  onClick={() => void remove(file)}
                  className="text-muted hover:bg-surface-muted hover:text-danger grid size-8 shrink-0 place-items-center rounded-md pointer-coarse:size-11"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </li>
          ))}
          {uploads.map((item) => (
            <li
              key={item.key}
              className="border-border flex w-60 max-w-full flex-col gap-2 rounded-[var(--radius-control)] border p-3 text-sm"
            >
              <span className="truncate">{item.name}</span>
              <progress
                aria-label={`Загрузка ${item.name}`}
                max={1}
                value={item.share}
                className="accent-primary h-1.5 w-full"
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
