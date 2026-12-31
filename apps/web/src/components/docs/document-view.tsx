"use client";

import { DOCUMENT_LIMITS, describeAppError, normalizeDbError } from "@teamspace/contracts";
import type { Editor, JSONContent } from "@tiptap/core";
import {
  Archive,
  ArchiveRestore,
  Ellipsis,
  FilePlus2,
  FileText,
  FolderInput,
  History,
  Link2,
} from "@/components/ui/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLive } from "@/components/live/live-provider";
import { ShellTools } from "@/components/shell/shell-tools";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SECTION_TITLE } from "@/components/ui/page";
import { failure, useToast } from "@/components/ui/toast";
import {
  createDocument,
  fetchDocument,
  fetchRevision,
  readLocalCopy,
  saveDocument,
  writeLocalCopy,
  type ServerDocument,
} from "@/lib/docs/api";
import { cleanContent, sameContent } from "@/lib/docs/content";
import { DocumentSaver } from "@/lib/docs/saver";
import type { DocumentNode, LinkedTaskView, ProjectOption } from "@/lib/docs/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { formatTimestamp } from "@/lib/tasks/format";
import type { MemberOption } from "@/lib/tasks/types";
import { ConflictDialog } from "./conflict-dialog";
import { DocumentEditor } from "./document-editor";
import { OutlineMenu, OutlinePanel, SaveStatus, TitleField, useSaverState } from "./document-parts";
import { HistoryDialog } from "./history-dialog";
import { LinkedTasks } from "./linked-items";
import { CreateDocumentDialog, MoveDocumentDialog } from "./place-dialogs";

const CHECK_MS = 30_000;

type Props = {
  document: {
    id: string;
    title: string;
    content: JSONContent;
    revision: number;
    updated_at: string;
    updated_by: string | null;
    parent_id: string | null;
    project_id: string | null;
    archived: boolean;
  };
  level: number;
  childPages: { id: string; title: string }[];
  tasks: LinkedTaskView[];
  nodes: DocumentNode[];
  projects: ProjectOption[];
  members: MemberOption[];
  workspaceId: string;
  slug: string;
  userId: string;
  timezone: string;
  /** Роль и проект допускают правку. Архивный документ при этом можно только восстановить. */
  canManage: boolean;
  /** Путь к документу в первой строке страницы. */
  path: ReactNode;
};

export function DocumentView(props: Props) {
  const { document: doc, workspaceId, slug, userId, timezone, canManage } = props;
  const editable = canManage && !doc.archived;
  const router = useRouter();
  const { notify } = useToast();
  const [saver] = useState(
    () =>
      new DocumentSaver({
        title: doc.title,
        content: doc.content,
        revision: doc.revision,
        savedAt: doc.updated_at,
        save: (draft, revision, explicit) => saveDocument(doc.id, draft, revision, explicit),
        onUnsaved: (draft, revision) => writeLocalCopy(userId, doc.id, draft, revision),
      }),
  );
  const editor = useRef<Editor | null>(null);
  const restored = useRef(false);
  const { status, revision } = useSaverState(saver);
  const [dialog, setDialog] = useState<"history" | "move" | "archive" | null>(null);
  const [comparing, setComparing] = useState(true);
  const [leaving, setLeaving] = useState<string | null>(null);

  const names = new Map(props.members.map((member) => [member.user_id, member.display_name]));
  const nameOf = (id: string | null) =>
    id ? (names.get(id) ?? "Бывший участник") : "Удалённый пользователь";
  const formatTime = (iso: string) => formatTimestamp(iso, timezone);

  /** Показывает в редакторе то, что лежит в очереди сохранения. */
  const syncEditor = useCallback(() => {
    const current = editor.current;
    if (!current || current.isDestroyed) return;
    const { content } = saver.getDraft();
    if (!sameContent(cleanContent(current.getJSON()), cleanContent(content))) {
      current.commands.setContent(content, { emitUpdate: false });
    }
  }, [saver]);

  const onReady = useCallback(
    (next: Editor | null) => {
      editor.current = next;
      syncEditor();
    },
    [syncEditor],
  );

  const accept = useCallback(
    (server: ServerDocument) => {
      saver.reset(
        { title: server.title, content: server.content },
        server.revision,
        server.savedAt,
      );
      syncEditor();
    },
    [saver, syncEditor],
  );

  /** Другая вкладка или коллега могли сохранить новую редакцию. */
  const check = useCallback(async () => {
    if (saver.getState().status === "saving" || saver.getState().status === "conflict") return;
    const current = await fetchRevision(doc.id).catch(() => undefined);
    const newer = () => {
      const state = saver.getState();
      return (
        state.status !== "saving" && state.status !== "conflict" && state.revision < (current ?? 0)
      );
    };
    if (!newer()) return;
    if (saver.getState().status !== "saved") {
      saver.markConflict();
      return;
    }
    const server = await fetchDocument(doc.id).catch(() => null);
    if (!server || !newer()) return;
    if (saver.getState().status === "saved") accept(server);
    else saver.markConflict();
  }, [accept, doc.id, saver]);

  // Возврат на страницу: восстанавливаем текст, который не успел сохраниться в этой вкладке.
  useEffect(() => {
    if (!editable || restored.current) return;
    restored.current = true;
    const copy = readLocalCopy(userId, doc.id);
    if (!copy) return;
    const { title, content } = saver.getDraft();
    if (copy.title === title && sameContent(copy.content, content)) {
      writeLocalCopy(userId, doc.id, null, 0);
      return;
    }
    const outdated = copy.revision !== saver.getState().revision;
    saver.change({ title: copy.title, content: copy.content });
    // Сервер ушёл вперёд: решает человек, автоматической записи поверх не будет.
    if (outdated) saver.markConflict();
    else notify({ tone: "info", title: "Восстановлены несохранённые правки" });
    syncEditor();
  }, [doc.id, editable, notify, saver, syncEditor, userId]);

  useEffect(() => {
    const onVisible = () => {
      if (window.document.visibilityState === "visible") void check();
      else void saver.flush();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (saver.getState().status !== "saved") event.preventDefault();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // По коду клавиши: в русской раскладке event.key равен «ы».
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.code !== "KeyS") return;
      event.preventDefault();
      if (editable) void saver.flush(true);
    };
    const onFocus = () => void check();
    void check();
    const timer = setInterval(() => {
      if (window.document.visibilityState === "visible") void check();
    }, CHECK_MS);
    window.document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearInterval(timer);
      window.document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("keydown", onKeyDown);
      saver.dispose();
    };
  }, [check, editable, saver]);

  const { listen } = useLive();
  useEffect(
    () =>
      listen((event) => {
        if (event.type !== "resync") return;
        void check();
        // После сбоя сети сохранение продолжается само, при расхождении редакций — останавливается.
        if (editable && saver.getState().status === "error") void saver.flush();
      }),
    [check, editable, listen, saver],
  );

  // Для списка «Недавние документы». Неудача на чтение не влияет.
  useEffect(() => {
    void (async () => {
      await createSupabaseBrowserClient().rpc("visit_document", { p_document: doc.id });
    })();
  }, [doc.id]);

  // Переход внутри приложения ждёт ответа сервера. Перехват на фазе погружения — раньше Link.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (saver.getState().status === "saved" || event.button !== 0) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.download) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      const href = url.pathname + url.search + url.hash;
      void saver.flush().then((saved) => {
        if (saved) router.push(href);
        else setLeaving(href);
      });
    };
    window.document.addEventListener("click", onClick, true);
    return () => window.document.removeEventListener("click", onClick, true);
  }, [router, saver]);

  function goToHeading(index: number) {
    const heading = editor.current?.view.dom.querySelectorAll("h1, h2, h3")[index];
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }

  function resolveWithServer(server: ServerDocument) {
    accept(server);
    // Следующий конфликт снова откроет сравнение сам.
    setComparing(true);
  }

  const [copyKey, setCopyKey] = useState(() => crypto.randomUUID());
  async function saveCopy(server: ServerDocument): Promise<string | null> {
    const draft = saver.getDraft();
    const suffix = " (моя копия)";
    const title = (draft.title.trim() || server.title).slice(
      0,
      DOCUMENT_LIMITS.titleMax - suffix.length,
    );
    const result = await createDocument({
      workspaceId,
      projectId: doc.project_id,
      parentId: doc.parent_id,
      title: title + suffix,
      content: draft.content,
      commandKey: copyKey,
    });
    if ("error" in result) return describeAppError(result.error);
    setCopyKey(crypto.randomUUID());
    resolveWithServer(server);
    notify({ tone: "success", title: "Ваша копия сохранена отдельным документом" });
    router.push(`/w/${slug}/docs/${result.id}`);
    return null;
  }

  async function restoreVersion(versionId: string): Promise<string | null> {
    // Правки, набранные перед восстановлением, должны попасть в историю.
    if (!(await saver.flush())) return "Сначала сохраните текущие правки.";
    const { error } = await createSupabaseBrowserClient().rpc("restore_document", {
      p_document: doc.id,
      p_expected_revision: saver.getState().revision,
      p_version: versionId,
    });
    if (error) return describeAppError(normalizeDbError(error));
    const server = await fetchDocument(doc.id).catch(() => null);
    if (server) accept(server);
    else router.refresh();
    setDialog(null);
    notify({ tone: "success", title: "Версия восстановлена" });
    return null;
  }

  async function setArchived(archived: boolean) {
    setDialog(null);
    if (archived) await saver.flush();
    const { error } = await createSupabaseBrowserClient().rpc("set_document_archived", {
      p_document: doc.id,
      p_archived: archived,
    });
    if (error) {
      notify(failure("Не выполнено", error, () => void setArchived(archived)));
      return;
    }
    notify({ tone: "success", title: archived ? "Документ в архиве" : "Документ восстановлен" });
    router.refresh();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname);
      notify({ tone: "success", title: "Ссылка скопирована" });
    } catch {
      notify({ tone: "error", title: "Не удалось скопировать ссылку" });
    }
  }

  function downloadDraft() {
    const { title, content } = saver.getDraft();
    const text = editor.current?.getText({ blockSeparator: "\n\n" }) ?? JSON.stringify(content);
    const url = URL.createObjectURL(
      new Blob([`${title}\n\n${text}\n`], { type: "text/plain;charset=utf-8" }),
    );
    const link = window.document.createElement("a");
    link.href = url;
    link.download = `${title.replace(/[\\/:*?"<>|]/g, " ").trim() || "Документ"}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const canNest = editable && props.level < DOCUMENT_LIMITS.levels;
  const saveStatus = (
    <SaveStatus saver={saver} timezone={timezone} onCompare={() => setComparing(true)} />
  );

  return (
    // Стекло каркаса остаётся вокруг, текст лежит на сплошном листе.
    <div className="grid grid-cols-[minmax(0,860px)] justify-center gap-8 xl:grid-cols-[minmax(0,860px)_200px]">
      <div className="flex min-w-0 flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {props.path}
          <div className="flex items-center gap-1">
            {doc.archived ? <Badge tone="warning">В архиве, только чтение</Badge> : null}
            {!editable && !doc.archived ? <Badge>Только чтение</Badge> : null}
            <ShellTools compact />
            <OutlineMenu saver={saver} onGo={goToHeading} />
            <Button
              variant="quiet"
              size="sm"
              className="px-2.5! pointer-coarse:h-11!"
              onClick={() => setDialog("history")}
            >
              <History className="size-4" aria-hidden="true" />
              История
            </Button>
            <Menu>
              <MenuTrigger asChild>
                <Button
                  variant="quiet"
                  size="icon"
                  aria-label="Действия с документом"
                  title="Действия с документом"
                  className="size-8! pointer-coarse:size-11!"
                >
                  <Ellipsis className="size-4" aria-hidden="true" />
                </Button>
              </MenuTrigger>
              <MenuContent label="Действия с документом">
                <MenuItem icon={<Link2 className="size-4" />} onSelect={() => void copyLink()}>
                  Скопировать ссылку
                </MenuItem>
                {editable ? (
                  <>
                    <MenuItem
                      icon={<FolderInput className="size-4" />}
                      onSelect={() => setDialog("move")}
                    >
                      Перенести
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem
                      icon={<Archive className="size-4" />}
                      onSelect={() => setDialog("archive")}
                    >
                      В архив
                    </MenuItem>
                  </>
                ) : null}
                {canManage && doc.archived ? (
                  <MenuItem
                    icon={<ArchiveRestore className="size-4" />}
                    onSelect={() => void setArchived(false)}
                  >
                    Восстановить из архива
                  </MenuItem>
                ) : null}
              </MenuContent>
            </Menu>
          </div>
        </div>
        <article className="bg-surface flex min-w-0 flex-col gap-4 rounded-[18px] px-4 pt-5 pb-8 max-md:-mx-2 max-md:-mb-2 md:px-10 md:pt-8 md:pb-10 xl:px-[50px]">
          <TitleField
            saver={saver}
            editable={editable}
            onEnter={() => editor.current?.commands.focus("start")}
          />
          {editable ? null : saveStatus}

          <DocumentEditor
            documentId={doc.id}
            content={doc.content}
            editable={editable}
            status={saveStatus}
            onReady={onReady}
            onChange={(content) => saver.change({ content })}
          />

          <div className="border-border mt-10 flex flex-col gap-8 border-t pt-7">
            {props.childPages.length > 0 || canNest ? (
              <section aria-labelledby="children-title" className="flex flex-col gap-2">
                <div className="flex min-h-8 items-center justify-between gap-3">
                  <h2 id="children-title" className={SECTION_TITLE}>
                    Вложенные страницы
                  </h2>
                  {canNest ? (
                    <CreateDocumentDialog
                      workspaceId={workspaceId}
                      slug={slug}
                      nodes={props.nodes}
                      projects={props.projects}
                      place={{ parentId: doc.id, projectId: doc.project_id }}
                    >
                      <Button size="sm" variant="quiet" className="pointer-coarse:h-11!">
                        <FilePlus2 className="size-3.5" aria-hidden="true" />
                        Добавить
                      </Button>
                    </CreateDocumentDialog>
                  ) : null}
                </div>
                {props.childPages.length === 0 ? (
                  <p className="text-muted text-sm">Вложенных страниц нет.</p>
                ) : (
                  <ul className="-mx-2">
                    {props.childPages.map((page) => (
                      <li key={page.id}>
                        <Link
                          href={`/w/${slug}/docs/${page.id}`}
                          className="hover:bg-surface-muted flex min-h-10 items-center gap-2.5 rounded-xl px-2 py-2 text-sm pointer-coarse:min-h-11"
                        >
                          <FileText className="text-muted size-4 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 truncate">{page.title}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : null}
            <LinkedTasks
              documentId={doc.id}
              workspaceId={workspaceId}
              slug={slug}
              tasks={props.tasks}
              canWrite={editable}
            />
          </div>
        </article>
      </div>
      <aside aria-label="Навигация по документу" className="hidden xl:block">
        <div className="sticky top-20 max-h-[calc(100dvh-7rem)] overflow-y-auto">
          <OutlinePanel saver={saver} onGo={goToHeading} />
        </div>
      </aside>

      {status === "conflict" && comparing ? (
        <ConflictDialog
          documentId={doc.id}
          local={saver.getDraft()}
          nameOf={nameOf}
          formatTime={formatTime}
          onSaveCopy={saveCopy}
          onAcceptServer={resolveWithServer}
          onClose={() => setComparing(false)}
        />
      ) : null}
      {dialog === "history" ? (
        <HistoryDialog
          documentId={doc.id}
          revision={revision}
          editable={editable}
          nameOf={nameOf}
          formatTime={formatTime}
          onRestore={restoreVersion}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "move" ? (
        <MoveDocumentDialog
          documentId={doc.id}
          nodes={props.nodes}
          projects={props.projects}
          place={{ parentId: doc.parent_id, projectId: doc.project_id }}
          onClose={() => setDialog(null)}
        />
      ) : null}
      <Dialog
        open={dialog === "archive"}
        onOpenChange={(open) => (open ? undefined : setDialog(null))}
      >
        <DialogContent
          size="sm"
          title="Отправить документ в архив?"
          description="Вложенные страницы тоже уйдут в архив. Их можно читать и восстановить."
          footer={
            <>
              <DialogClose asChild>
                <Button variant="secondary">Отмена</Button>
              </DialogClose>
              <Button variant="danger" onClick={() => void setArchived(true)}>
                В архив
              </Button>
            </>
          }
        />
      </Dialog>
      <Dialog
        open={leaving !== null && status !== "conflict"}
        onOpenChange={(open) => (open ? undefined : setLeaving(null))}
      >
        <DialogContent
          size="sm"
          title="Правки не сохранены"
          description="Сервер не ответил. Текст останется в этой вкладке и вернётся, когда вы снова откроете документ. Для надёжности скачайте копию."
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  if (leaving) router.push(leaving);
                  setLeaving(null);
                }}
              >
                Уйти
              </Button>
              <Button variant="secondary" onClick={downloadDraft}>
                Скачать копию
              </Button>
              <Button onClick={() => setLeaving(null)}>Остаться</Button>
            </>
          }
        />
      </Dialog>
    </div>
  );
}
