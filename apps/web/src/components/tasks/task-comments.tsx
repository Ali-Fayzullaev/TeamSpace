"use client";

import { CHAT_LIMITS, describeAppError, normalizeDbError } from "@teamspace/contracts";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { RichText } from "@/components/chat/rich-text";
import { Button } from "@/components/ui/button";
import { SECTION_TITLE } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { failure, useToast } from "@/components/ui/toast";
import { useHydrated } from "@/components/ui/use-hydrated";
import { useUnsavedWarning } from "@/components/ui/use-unsaved-warning";
import { readDraft, writeDraft } from "@/lib/chat/drafts";
import type { TaskComment } from "@/lib/data/chat";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { formatTimestamp } from "@/lib/tasks/format";
import type { MemberOption } from "@/lib/tasks/types";

type Props = {
  taskId: string;
  comments: TaskComment[];
  members: MemberOption[];
  userId: string;
  timezone: string;
  canWrite: boolean;
};

/** Черновик лежит в хранилище вкладки, поэтому читается после гидратации. */
export function TaskComments(props: Props) {
  const hydrated = useHydrated();
  return <Comments key={hydrated ? "ready" : "server"} {...props} hydrated={hydrated} />;
}

function Comments({
  taskId,
  comments,
  members,
  userId,
  timezone,
  canWrite,
  hydrated,
}: Props & { hydrated: boolean }) {
  const router = useRouter();
  const { notify } = useToast();
  const draftKey = `${userId}:comment:${taskId}`;
  const [body, setBody] = useState(() => (hydrated ? readDraft(draftKey) : ""));
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  // Ключ меняется только после успеха: повтор при обрыве не создаёт второй комментарий.
  const [clientId, setClientId] = useState<string | null>(null);
  useUnsavedWarning(body.trim() !== "");
  const names = new Map(members.map((member) => [member.user_id, member.display_name]));
  const nameOf = (id: string | null) =>
    id ? (names.get(id) ?? "Бывший участник") : "Удалённый пользователь";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim()) {
      setError("Введите текст комментария");
      return;
    }
    const key = clientId ?? crypto.randomUUID();
    setClientId(key);
    setPending(true);
    const { error: rpcError } = await createSupabaseBrowserClient().rpc("add_task_comment", {
      p_task: taskId,
      p_body: body,
      p_client_id: key,
    });
    setPending(false);
    setError(rpcError ? describeAppError(normalizeDbError(rpcError)) : undefined);
    if (rpcError) return;
    setBody("");
    writeDraft(draftKey, "");
    setClientId(null);
    router.refresh();
  }

  async function remove(id: string) {
    const { error: rpcError } = await createSupabaseBrowserClient().rpc("delete_task_comment", {
      p_comment: id,
    });
    if (rpcError) {
      notify(failure("Комментарий не удалён", rpcError, () => void remove(id)));
    }
    router.refresh();
  }

  return (
    <section
      aria-labelledby="comments-title"
      className="border-border flex flex-col gap-4 border-t pt-7"
    >
      <h2 id="comments-title" className={SECTION_TITLE}>
        Комментарии
        {comments.length > 0 ? (
          <span className="text-muted tabular font-medium">{comments.length}</span>
        ) : null}
      </h2>
      {comments.length === 0 ? (
        <p className="text-muted text-sm">Комментариев пока нет.</p>
      ) : (
        <ol className="flex flex-col gap-4">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-3">
              <PersonAvatar
                name={nameOf(comment.author_id)}
                userId={comment.author_id}
                className="size-8 text-[11px]"
              />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-semibold">{nameOf(comment.author_id)}</span>
                  <span className="text-muted text-xs">
                    {formatTimestamp(comment.created_at, timezone)}
                  </span>
                </p>
                {comment.deleted_at ? (
                  <p className="text-muted text-sm italic">Комментарий удалён</p>
                ) : (
                  <RichText body={comment.body} nameOf={nameOf} userId={userId} />
                )}
              </div>
              {canWrite && comment.author_id === userId && !comment.deleted_at ? (
                <Button
                  size="sm"
                  variant="quiet"
                  className="pointer-coarse:h-11!"
                  onClick={() => void remove(comment.id)}
                >
                  Удалить
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {canWrite ? (
        <form onSubmit={onSubmit} noValidate className="flex gap-3">
          <PersonAvatar name={nameOf(userId)} userId={userId} className="size-8 text-[11px]" />
          <div className="min-w-0 flex-1">
            <div className="border-border field-focus rounded-[var(--radius-card)] border">
              <textarea
                aria-label="Новый комментарий"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "comment-error" : undefined}
                placeholder="Написать комментарий"
                rows={2}
                maxLength={CHAT_LIMITS.messageMax}
                value={body}
                readOnly={!hydrated}
                onChange={(event) => {
                  setBody(event.target.value);
                  writeDraft(draftKey, event.target.value);
                  // Другой текст — другая команда: прежний ключ вернул бы старый комментарий.
                  setClientId(null);
                }}
                className="placeholder:text-muted block field-sizing-content max-h-80 min-h-14 w-full resize-none bg-transparent px-3.5 pt-3 text-sm leading-[22px] outline-none"
              />
              <div className="flex justify-end px-2 pb-2">
                <SubmitButton
                  loading={pending}
                  size="sm"
                  // Пока писать нечего, красного на экране нет.
                  variant={body.trim() ? "primary" : "secondary"}
                  className="pointer-coarse:h-11!"
                >
                  Отправить комментарий
                </SubmitButton>
              </div>
            </div>
            {error ? (
              <p id="comment-error" className="text-danger mt-1.5 text-xs leading-[18px]">
                {error}
              </p>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}
