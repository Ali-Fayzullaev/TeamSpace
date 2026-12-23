"use client";

import { channelNameSchema, describeAppError, normalizeDbError } from "@teamspace/contracts";
import { Archive, FolderKanban, Hash, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { plural } from "@/lib/chat/format";
import type { ChatChannel } from "@/lib/chat/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { useChat } from "./chat-provider";
import { NewDirectDialog, PeerAvatar } from "./direct";

export function ChannelIcon({ channel, className }: { channel: ChatChannel; className?: string }) {
  if (channel.kind === "direct") {
    return (
      <PeerAvatar name={channel.name} userId={channel.peer_id} className="size-5 text-[9px]" />
    );
  }
  const Icon = channel.archived ? Archive : channel.kind === "project" ? FolderKanban : Hash;
  return <Icon className={cn("size-4 shrink-0", className)} aria-hidden="true" />;
}

/** Рамка раздела: на широком экране список и канал рядом, на телефоне — по одному. */
export function ChatFrame({ children }: { children: ReactNode }) {
  const { slug } = useChat();
  const pathname = usePathname();
  const atRoot = pathname === `/w/${slug}/chat`;
  return (
    <div className="-mx-4 -mt-6 -mb-24 flex h-[calc(100dvh-7.5rem-env(safe-area-inset-bottom))] min-w-0 md:-mx-8 md:-mb-10 md:h-[calc(100dvh-4rem)] lg:-mt-8">
      <div
        className={cn(
          "border-border bg-surface w-full shrink-0 flex-col md:flex md:w-[232px] md:border-r",
          atRoot ? "flex" : "hidden",
        )}
      >
        <ChannelList />
      </div>
      <div className={cn("min-w-0 flex-1", atRoot && "max-md:hidden")}>{children}</div>
    </div>
  );
}

function ChannelList() {
  const { slug, channels, role, archived } = useChat();
  const pathname = usePathname();
  const canManage = !archived && (role === "owner" || role === "admin");
  const groups = [
    [
      "Каналы",
      channels.filter((item) => !item.archived && ["general", "custom"].includes(item.kind)),
    ],
    ["Проекты", channels.filter((item) => !item.archived && item.kind === "project")],
    ["Личные", channels.filter((item) => item.kind === "direct" && !item.dormant)],
    ["Архив", channels.filter((item) => item.archived)],
  ] as const;
  return (
    <>
      <div className="flex h-14 items-center justify-between gap-2 pr-2 pl-4">
        <h1 className="text-base font-semibold">Чаты</h1>
        {canManage ? <CreateChannelDialog /> : null}
      </div>
      <nav
        aria-label="Каналы"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-4"
      >
        {groups.map(([title, items]) =>
          items.length === 0 && title !== "Личные" ? null : (
            <section key={title} aria-label={title}>
              <div className="flex items-center justify-between pb-1 pl-2">
                <h2 className="text-muted text-xs font-medium">{title}</h2>
                {title === "Личные" ? (
                  <NewDirectDialog className="text-muted size-7 rounded-lg pointer-coarse:size-11" />
                ) : null}
              </div>
              {items.length === 0 ? (
                <p className="text-muted px-2 text-xs">Напишите коллеге: чат увидите вы двое.</p>
              ) : null}
              <ul className="flex flex-col gap-0.5">
                {items.map((channel) => {
                  const href = `/w/${slug}/chat/${channel.id}`;
                  const current = pathname === href;
                  return (
                    <li key={channel.id}>
                      <Link
                        href={href}
                        aria-current={current ? "page" : undefined}
                        className={cn(
                          "flex h-9 items-center gap-2 rounded-lg px-2 text-sm pointer-coarse:h-11",
                          current ? "bg-primary-soft text-primary" : "hover:bg-surface-muted",
                          channel.unread > 0 || current ? "font-medium" : "text-muted",
                        )}
                      >
                        <ChannelIcon channel={channel} />
                        <span className="min-w-0 flex-1 truncate">{channel.name}</span>
                        {channel.unread > 0 ? (
                          <span
                            aria-label={plural(
                              channel.unread,
                              "непрочитанное",
                              "непрочитанных",
                              "непрочитанных",
                            )}
                            className="bg-primary text-on-primary tabular min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold"
                          >
                            {channel.unread > 99 ? "99+" : channel.unread}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ),
        )}
      </nav>
    </>
  );
}

function CreateChannelDialog() {
  const { workspaceId, slug, refreshChannels } = useChat();
  const router = useRouter();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [commandKey, setCommandKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = channelNameSchema.safeParse(new FormData(event.currentTarget).get("name"));
    setError(null);
    setNameError(name.success ? undefined : name.error.issues[0]?.message);
    if (!name.success) return;
    setPending(true);
    const { data, error: rpcError } = await createSupabaseBrowserClient().rpc("create_channel", {
      p_workspace: workspaceId,
      p_name: name.data,
      p_command_key: commandKey,
    });
    setPending(false);
    if (rpcError) {
      setError(describeAppError(normalizeDbError(rpcError)));
      return;
    }
    setOpen(false);
    void refreshChannels();
    router.push(`/w/${slug}/chat/${data}`);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(null);
        setNameError(undefined);
        if (next) setCommandKey(crypto.randomUUID());
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Создать канал">
          <Plus className="size-4" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Новый канал"
        description="Канал увидят все участники пространства."
        size="sm"
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Отмена</Button>
            </DialogClose>
            <Button type="submit" form={formId} loading={pending}>
              Создать канал
            </Button>
          </>
        }
      >
        <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          <Input name="name" label="Название" maxLength={80} error={nameError} required />
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** На широком экране раздел сразу открывает общий канал, на телефоне остаётся список. */
export function ChatIndex() {
  const { slug, channels } = useChat();
  const router = useRouter();
  const general = channels.find((channel) => channel.kind === "general")?.id;
  useEffect(() => {
    if (general && window.matchMedia("(min-width: 768px)").matches) {
      router.replace(`/w/${slug}/chat/${general}`);
    }
  }, [general, router, slug]);
  return null;
}
