"use client";

import { WORKSPACE_ROLE_LABELS, describeAppError, normalizeDbError } from "@teamspace/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Search, SquarePen } from "@/components/ui/icons";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { GlassPicture } from "@/components/brand/glass-picture";
import { TypingContext, useLive, useOnline } from "@/components/live/live-provider";
import { typingPlace, usePresence } from "@/components/live/use-presence";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import type { ChatChannel } from "@/lib/chat/types";
import { channelsKey } from "@/lib/live/members";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { PersonAvatar } from "./person-avatar";

/** Открывает переписку с человеком. Уже известная открывается сразу, без запроса. */
export function useOpenDirect() {
  const { workspaceId, slug } = useLive();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { notify } = useToast();
  const [opening, setOpening] = useState<string | null>(null);
  const open = useCallback(
    async (personId: string) => {
      const known = queryClient
        .getQueryData<ChatChannel[]>(channelsKey(workspaceId))
        ?.find((channel) => channel.peer_id === personId);
      if (known) {
        router.push(`/w/${slug}/chat/${known.id}`);
        return true;
      }
      setOpening(personId);
      const { data, error } = await createSupabaseBrowserClient().rpc("open_direct", {
        p_workspace: workspaceId,
        p_user: personId,
      });
      setOpening(null);
      if (error) {
        notify({
          tone: "error",
          title: "Не удалось открыть переписку",
          description: describeAppError(normalizeDbError(error)),
        });
        return false;
      }
      void queryClient.invalidateQueries({ queryKey: channelsKey(workspaceId) });
      router.push(`/w/${slug}/chat/${data}`);
      return true;
    },
    [notify, queryClient, router, slug, workspaceId],
  );
  return { open, opening };
}

/** Аватар собеседника с отметкой «в сети». Состояние словами добавляет место вывода. */
export function PeerAvatar({
  name,
  userId,
  className,
}: {
  name: string;
  userId: string | null;
  className?: string;
}) {
  const online = useOnline();
  return (
    <span className="relative shrink-0">
      <PersonAvatar name={name} userId={userId} className={className} />
      {userId && online.has(userId) ? (
        <span
          aria-hidden="true"
          className="bg-success ring-surface absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2"
        />
      ) : null}
    </span>
  );
}

/** Выбор человека для новой переписки. */
export function NewDirectDialog({
  className,
  main = false,
}: {
  className?: string;
  /** Главное действие раздела: чёрная кнопка с подписью. */
  main?: boolean;
}) {
  const { members, userId } = useLive();
  const online = useOnline();
  const { open: openDirect, opening } = useOpenDirect();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase("ru");
  const people = members.filter((member) => member.user_id !== userId);
  const visible = people.filter((member) =>
    member.display_name.toLocaleLowerCase("ru").includes(needle),
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setQuery("");
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant={main ? "primary" : "ghost"}
          size={main ? "md" : "icon"}
          aria-label={main ? undefined : "Написать человеку"}
          title={main ? undefined : "Написать человеку"}
          className={className}
        >
          <SquarePen className={main ? "size-4" : "size-5"} aria-hidden="true" />
          {main ? "Написать человеку" : null}
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Личное сообщение"
        description="Переписку увидите только вы двое. Владелец пространства её не читает."
        size="sm"
      >
        <label className="border-border bg-card field-focus mb-2 flex h-10 items-center gap-2 rounded-full border px-4 pointer-coarse:h-11">
          <Search className="text-muted size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">Кому написать</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Имя"
            className="placeholder:text-muted min-w-0 flex-1 bg-transparent text-sm outline-none pointer-coarse:text-base"
          />
        </label>
        {visible.length === 0 ? (
          <p className="text-muted py-6 text-center text-sm">
            {people.length === 0 ? "Кроме вас, здесь пока никого нет." : "Никого не нашли"}
          </p>
        ) : (
          <ul aria-label="Участники" className="-mx-2 flex max-h-[320px] flex-col overflow-y-auto">
            {visible.map((member) => (
              <li key={member.user_id}>
                <button
                  type="button"
                  disabled={opening !== null}
                  onClick={() =>
                    void openDirect(member.user_id).then((done) => {
                      if (!done) return;
                      setOpen(false);
                    })
                  }
                  className="hover:bg-surface-muted flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left disabled:opacity-60"
                >
                  <PeerAvatar
                    name={member.display_name}
                    userId={member.user_id}
                    className="size-8"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm leading-5 font-medium">
                      {member.display_name}
                    </span>
                    <span className="text-muted block text-xs leading-4">
                      {member.role === "viewer"
                        ? "Наблюдатель: прочитает, но не ответит"
                        : `${WORKSPACE_ROLE_LABELS[member.role]}${online.has(member.user_id) ? " · в сети" : ""}`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Подпись под именем собеседника: видно, что чат закрыт для остальных. */
export function DirectCaption({ peerId }: { peerId: string | null }) {
  const online = useOnline();
  return (
    <p className="text-muted flex items-center gap-1 truncate">
      <Lock className="size-3 shrink-0" aria-hidden="true" />
      <span className="truncate">
        {peerId && online.has(peerId) ? "В сети · " : ""}видите только вы двое
      </span>
    </p>
  );
}

/**
 * «Печатает…» личной переписки в её собственной закрытой теме. В общей теме пространства
 * такой сигнал показал бы всем, кто с кем переписывается.
 */
export function DirectTyping({ channelId, children }: { channelId: string; children: ReactNode }) {
  const { userId, listen } = useLive();
  const { typing, sendTyping, stopTyping } = usePresence(`direct:${channelId}`, userId, () => {});
  useEffect(
    () =>
      listen((event) => {
        if (event.type !== "change" || event.table !== "messages") return;
        const { author_id: author, channel_id: channel, parent_id: parent } = event.row;
        if (author && channel === channelId) {
          stopTyping(author, typingPlace(channelId, parent ?? null));
        }
      }),
    [listen, channelId, stopTyping],
  );
  const value = useMemo(() => ({ typing, sendTyping }), [typing, sendTyping]);
  return <TypingContext.Provider value={value}>{children}</TypingContext.Provider>;
}

/** Пустая переписка: сразу видно, кому она доступна. */
export function DirectIntro({ name, writable }: { name: string; writable: boolean }) {
  return (
    <div className="m-auto flex max-w-sm flex-col items-center gap-2 px-6 py-4 text-center">
      <GlassPicture name="chat" className="mb-3" />
      <h2 className="text-xl font-semibold tracking-[-0.02em]">{name}</h2>
      <p className="text-muted text-sm">
        {writable
          ? "Начало вашей переписки. Сообщения и файлы видите только вы двое."
          : "Сообщений пока нет."}
      </p>
    </div>
  );
}
