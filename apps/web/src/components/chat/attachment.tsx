"use client";

import { describeAppError } from "@teamspace/contracts";
import { Download, FileText, ImageOff } from "@/components/ui/icons";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { signAttachment } from "@/lib/chat/api";
import { formatBytes } from "@/lib/chat/format";
import type { AttachmentView } from "@/lib/chat/types";

function useDownload(file: AttachmentView) {
  const { notify } = useToast();
  return async () => {
    const result = await signAttachment(file.id, true);
    if ("error" in result) {
      notify({
        tone: "error",
        title: "Файл не скачан",
        description: describeAppError(result.error),
      });
      return;
    }
    const link = document.createElement("a");
    link.href = result.url;
    link.download = file.name;
    link.click();
  };
}

export function Attachment({ file }: { file: AttachmentView }) {
  return file.mime.startsWith("image/") ? <ImageCard file={file} /> : <FileCard file={file} />;
}

function FileCard({ file }: { file: AttachmentView }) {
  const download = useDownload(file);
  return (
    <button
      type="button"
      onClick={() => void download()}
      aria-label={`Скачать ${file.name}`}
      className="border-border bg-surface-muted hover:bg-primary-soft flex w-full max-w-[320px] items-center gap-3 rounded-[var(--radius-control)] border p-2.5 text-left"
    >
      <span className="bg-danger-soft text-danger grid size-9 shrink-0 place-items-center rounded-full">
        <FileText className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{file.name}</span>
        <span className="text-muted block text-xs">{formatBytes(file.byte_size)}</span>
      </span>
      <Download className="text-muted size-4 shrink-0" aria-hidden="true" />
    </button>
  );
}

/** Место под изображение постоянное, поэтому загрузка не сдвигает ленту. */
function ImageCard({ file }: { file: AttachmentView }) {
  const box = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState<string | null>(null);
  const download = useDownload(file);

  // Ссылка запрашивается, когда изображение подходит к области просмотра.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void signAttachment(file.id).then((result) => {
          if (!active) return;
          if ("url" in result) setUrl(result.url);
          else setFailed(true);
        });
      },
      { rootMargin: "300px" },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [file.id]);

  async function show() {
    setFull(null);
    setOpen(true);
    const result = await signAttachment(file.id);
    if ("url" in result) setFull(result.url);
    else {
      setOpen(false);
      setFailed(true);
    }
  }

  return (
    <>
      <button
        ref={box}
        type="button"
        onClick={() => void show()}
        aria-label={`Открыть изображение ${file.name}`}
        className="border-border bg-surface-muted grid h-[168px] w-[240px] max-w-full place-items-center overflow-hidden rounded-[var(--radius-control)] border"
      >
        {url && !failed ? (
          // Подписанная ссылка живёт минуту: оптимизатор Next её кешировать не должен.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={file.name}
            onError={() => setFailed(true)}
            className="size-full object-cover"
          />
        ) : failed ? (
          <span className="text-muted flex flex-col items-center gap-1 px-3 text-xs">
            <ImageOff className="size-5" aria-hidden="true" />
            Изображение недоступно
          </span>
        ) : null}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title={file.name}
          description={formatBytes(file.byte_size)}
          className="sm:max-w-[min(960px,90vw)] [&_h2]:break-all"
          footer={
            <Button variant="secondary" onClick={() => void download()}>
              <Download className="size-4" aria-hidden="true" />
              Скачать
            </Button>
          }
        >
          {full ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={full} alt={file.name} className="mx-auto max-h-[64dvh] max-w-full" />
          ) : (
            <div className="bg-surface-muted animate-pulse-soft h-[40dvh] rounded-lg" />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
