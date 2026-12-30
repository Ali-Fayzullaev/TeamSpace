"use client";

import { CHAT_LIMITS, FILE_ACCEPT, describeAppError } from "@teamspace/contracts";
import { FileText, ImageIcon, Paperclip, SendHorizontal, X } from "@/components/ui/icons";
import { useEffect, useRef, useState } from "react";
import { useTyping } from "@/components/live/live-provider";
import { typingPlace } from "@/components/live/use-presence";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { useToast } from "@/components/ui/toast";
import { useHydrated } from "@/components/ui/use-hydrated";
import { useUnsavedWarning } from "@/components/ui/use-unsaved-warning";
import { quoteOf, uploadFile } from "@/lib/chat/api";
import { readDraft, writeDraft } from "@/lib/chat/drafts";
import { decodeMentions, encodeMentions, formatBytes } from "@/lib/chat/format";
import type { AttachmentView, MessageView } from "@/lib/chat/types";
import { useLive } from "@/components/live/live-provider";
import { useChat } from "./chat-provider";
import { MentionTextarea } from "./mention-textarea";
import { overFeed } from "./over-feed";
import { Quote } from "./quote";

type Upload = {
  key: string;
  name: string;
  size: number;
  mime: string;
  share: number;
  abort: AbortController;
  done?: AttachmentView;
  error?: string;
};

type Props = {
  channelId: string;
  rootId: string | null;
  replyTo?: MessageView | null;
  onCancelReply?: () => void;
  label: string;
  autoFocus?: boolean;
};

/** Черновик читается из хранилища вкладки, поэтому поле появляется после гидратации. */
export function Composer(props: Props) {
  const hydrated = useHydrated();
  return (
    <div
      data-composer=""
      ref={overFeed("--chat-bottom")}
      className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-3 pt-2 pb-3"
    >
      {hydrated ? (
        <ComposerForm key={`${props.channelId}:${props.rootId ?? ""}`} {...props} />
      ) : (
        <div className="frost border-glass-line mx-auto h-[54px] max-w-[828px] rounded-[27px] border pointer-coarse:h-[58px]" />
      )}
    </div>
  );
}

function ComposerForm({ channelId, rootId, replyTo, onCancelReply, label, autoFocus }: Props) {
  const { members, nameOf, send, userId } = useChat();
  const { guest } = useLive();
  const { notify } = useToast();
  const { sendTyping } = useTyping();
  const draftKey = `${userId}:${channelId}:${rootId ?? ""}`;
  const [text, setText] = useState(() => decodeMentions(readDraft(draftKey), nameOf));
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const chosen = useRef(new Map<string, string>());
  const picker = useRef<HTMLInputElement>(null);
  const running = useRef(new Set<AbortController>());

  useEffect(() => {
    const controllers = running.current;
    return () => {
      for (const controller of controllers) controller.abort();
    };
  }, []);

  const uploading = uploads.some((item) => !item.done && !item.error);
  const failed = uploads.some((item) => item.error);
  const ready = uploads.flatMap((item) => (item.done ? [item.done] : []));
  useUnsavedWarning(text.trim() !== "" || uploads.length > 0);
  const canSend = !uploading && !failed && (text.trim() !== "" || ready.length > 0);

  function change(next: string) {
    setText(next);
    writeDraft(draftKey, encodeMentions(next, members, chosen.current));
  }

  function submit() {
    if (!canSend) return;
    const body = encodeMentions(text, members, chosen.current).trim();
    if (body.length > CHAT_LIMITS.messageMax) {
      notify({ tone: "error", title: "Сообщение длиннее 8000 символов" });
      return;
    }
    send({
      channelId,
      rootId,
      parentId: rootId ? (replyTo?.id ?? rootId) : null,
      quote: replyTo ? quoteOf(replyTo) : null,
      body,
      files: ready,
    });
    change("");
    setUploads([]);
    chosen.current.clear();
    onCancelReply?.();
  }

  function patch(key: string, next: Partial<Upload>) {
    setUploads((current) =>
      current.map((item) => (item.key === key ? { ...item, ...next } : item)),
    );
  }

  function attach(files: File[]) {
    const free = CHAT_LIMITS.filesMax - uploads.length;
    if (files.length > free) {
      notify({
        tone: "error",
        title: `К сообщению можно приложить не больше ${CHAT_LIMITS.filesMax} файлов`,
      });
    }
    const added = files.slice(0, Math.max(free, 0)).map((file) => {
      const item: Upload = {
        key: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        mime: file.type,
        share: 0,
        abort: new AbortController(),
      };
      // Проверяем до отправки то, что можно узнать сразу. Содержимое проверит сервер.
      if (file.size > CHAT_LIMITS.fileBytesMax) {
        item.error = describeAppError({ code: "TOO_LARGE", detail: "file_size" });
      } else if (!FILE_ACCEPT.split(",").some((end) => file.name.toLowerCase().endsWith(end))) {
        item.error = describeAppError({ code: "UNSUPPORTED_TYPE", detail: "file_type" });
      }
      return { item, file };
    });
    setUploads((current) => [...current, ...added.map(({ item }) => item)]);
    for (const { item, file } of added) {
      if (item.error) continue;
      running.current.add(item.abort);
      void uploadFile({ kind: "channel", id: channelId }, file, item.abort.signal, (share) =>
        patch(item.key, { share }),
      ).then((result) => {
        running.current.delete(item.abort);
        if ("file" in result) patch(item.key, { done: result.file, share: 1 });
        else if ("error" in result) patch(item.key, { error: describeAppError(result.error) });
      });
    }
  }

  function remove(item: Upload) {
    item.abort.abort();
    setUploads((current) => current.filter((entry) => entry.key !== item.key));
  }

  return (
    <form
      data-ready={canSend || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || !replyTo) return;
        event.preventDefault();
        event.stopPropagation();
        onCancelReply?.();
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(false);
        attach([...event.dataTransfer.files]);
      }}
      className={cn(
        "frost field-focus shadow-menu pointer-events-auto mx-auto max-w-[828px] rounded-[27px] border transition-colors duration-150",
        dragging ? "border-primary bg-primary-soft" : "border-glass-line",
      )}
    >
      {replyTo ? (
        <div className="text-muted flex items-center gap-1 pt-2 pr-1.5 pl-3">
          <Quote quote={quoteOf(replyTo)} className="flex-1" />
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Отменить ответ"
            className="hover:bg-surface-muted grid size-9 shrink-0 place-items-center rounded-full pointer-coarse:size-11"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {uploads.length > 0 ? (
        <ul aria-label="Файлы к сообщению" className="flex flex-col gap-1.5 px-3 pt-3">
          {uploads.map((item) => (
            <UploadRow key={item.key} item={item} onRemove={() => remove(item)} />
          ))}
        </ul>
      ) : null}
      <div className="flex items-end gap-1 p-[7px]">
        {guest ? null : (
          <>
            <input
              ref={picker}
              type="file"
              multiple
              accept={FILE_ACCEPT}
              aria-label="Выбрать файлы"
              tabIndex={-1}
              className="sr-only"
              onChange={(event) => {
                attach([...(event.target.files ?? [])]);
                event.target.value = "";
              }}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Прикрепить файл"
              title="PNG, JPEG, WebP или PDF до 10 МБ"
              className="text-muted size-[38px]! pointer-coarse:size-11!"
              onClick={() => picker.current?.click()}
            >
              <Paperclip className="size-5" aria-hidden="true" />
            </Button>
          </>
        )}
        <div className="min-w-0 flex-1">
          <MentionTextarea
            value={text}
            channelId={channelId}
            onValue={(next) => {
              change(next);
              if (next.trim()) sendTyping(typingPlace(channelId, rootId));
            }}
            onSubmit={submit}
            onChoose={(name, id) => chosen.current.set(name, id)}
            onPaste={(event) => {
              const files = [...event.clipboardData.files];
              if (files.length === 0) return;
              event.preventDefault();
              attach(files);
            }}
            aria-label={label}
            placeholder={rootId ? "Ответ" : "Сообщение"}
            autoFocus={autoFocus}
          />
        </div>
        <Button
          type="submit"
          variant={canSend ? "primary" : "ghost"}
          size="icon"
          aria-label="Отправить"
          disabled={!canSend}
          className="size-[38px]! pointer-coarse:size-11!"
        >
          <SendHorizontal className="size-5" aria-hidden="true" />
        </Button>
      </div>
    </form>
  );
}

function UploadRow({ item, onRemove }: { item: Upload; onRemove: () => void }) {
  const Icon = item.mime.startsWith("image/") ? ImageIcon : FileText;
  const percent = Math.round(item.share * 100);
  return (
    <li className="bg-surface-muted relative flex items-center gap-2 overflow-hidden rounded-lg py-1 pr-1 pl-2.5 text-xs">
      <Icon className="text-muted size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
      <span
        role={item.error ? "alert" : undefined}
        className={cn("tabular shrink-0", item.error ? "text-danger" : "text-muted")}
      >
        {item.error ??
          (item.done ? formatBytes(item.size) : `${formatBytes(item.size)} · ${percent}%`)}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={
          item.done || item.error ? `Убрать ${item.name}` : `Отменить загрузку ${item.name}`
        }
        className="text-muted hover:text-text grid size-7 shrink-0 place-items-center rounded-md pointer-coarse:size-11"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
      {item.done || item.error ? null : (
        <span
          role="progressbar"
          aria-label={`Загрузка ${item.name}`}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="bg-primary absolute bottom-0 left-0 h-0.5 transition-[width] duration-150"
          style={{ width: `${percent}%` }}
        />
      )}
    </li>
  );
}
