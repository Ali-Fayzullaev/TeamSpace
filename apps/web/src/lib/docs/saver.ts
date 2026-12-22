import { DOCUMENT_LIMITS, type AppError } from "@teamspace/contracts";
import type { JSONContent } from "@tiptap/core";
import { sameContent } from "./content";

export type DocumentDraft = { title: string; content: JSONContent };

export type SaveResult = { revision: number; savedAt: string } | { error: AppError };

export type SaverState = {
  status: "saved" | "dirty" | "saving" | "error" | "conflict";
  revision: number;
  savedAt: string;
  error: AppError | null;
};

type Options = DocumentDraft & {
  revision: number;
  savedAt: string;
  save: (draft: DocumentDraft, revision: number, explicit: boolean) => Promise<SaveResult>;
  /** Несохранённый текст или null, когда всё сохранено: для копии в пределах вкладки. */
  onUnsaved?: (draft: DocumentDraft | null, revision: number) => void;
};

const RETRY_MS = [2000, 5000, 15_000, 30_000];

/**
 * Очередь сохранения документа. Одновременно идёт один запрос; правки, сделанные во время него,
 * уходят следующим. При расхождении редакций автосохранение останавливается до решения человека.
 */
export class DocumentSaver {
  private state: SaverState;
  private draft: DocumentDraft;
  private stored: DocumentDraft;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private explicit = false;
  private attempts = 0;
  private listeners = new Set<() => void>();

  constructor(private readonly options: Options) {
    this.draft = { title: options.title, content: options.content };
    this.stored = this.draft;
    this.state = {
      status: "saved",
      revision: options.revision,
      savedAt: options.savedAt,
      error: null,
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getState = () => this.state;
  getDraft = () => this.draft;

  private emit() {
    for (const listener of this.listeners) listener();
  }

  private update(patch: Partial<SaverState>) {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  private isDirty() {
    return (
      this.draft.title !== this.stored.title ||
      !sameContent(this.draft.content, this.stored.content)
    );
  }

  private schedule(delay: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), delay);
  }

  change(patch: Partial<DocumentDraft>) {
    this.draft = { ...this.draft, ...patch };
    const dirty = this.isDirty();
    this.options.onUnsaved?.(dirty ? this.draft : null, this.state.revision);
    this.emit();
    if (this.state.status === "conflict") return;
    if (!dirty) {
      if (!this.running) {
        clearTimeout(this.timer);
        this.update({ status: "saved", error: null });
      }
      return;
    }
    if (!this.running) this.update({ status: "dirty" });
    this.schedule(DOCUMENT_LIMITS.autosaveMs);
  }

  /** Сохраняет сразу. true — на сервере лежит ровно то, что в редакторе. */
  async flush(explicit = false): Promise<boolean> {
    this.explicit ||= explicit;
    while (this.state.status !== "conflict" && (this.running || this.isDirty() || this.explicit)) {
      await (this.running ?? this.run());
      if (this.state.status === "error") return false;
    }
    return this.state.status !== "conflict";
  }

  private run(): Promise<void> {
    clearTimeout(this.timer);
    if (this.running || this.state.status === "conflict") return this.running ?? Promise.resolve();
    if (!this.isDirty() && !this.explicit) return Promise.resolve();
    this.running = this.send().finally(() => {
      this.running = null;
      if (this.state.status === "dirty") this.schedule(DOCUMENT_LIMITS.autosaveMs);
    });
    return this.running;
  }

  private async send() {
    const draft = this.draft;
    const explicit = this.explicit;
    this.explicit = false;
    this.update({ status: "saving", error: null });
    const result = await this.options.save(draft, this.state.revision, explicit);
    if ("error" in result) {
      if (result.error.code === "CONFLICT") {
        this.update({ status: "conflict", error: result.error });
        return;
      }
      this.update({ status: "error", error: result.error });
      if (result.error.code === "TEMPORARY_FAILURE") {
        this.schedule(RETRY_MS[Math.min(this.attempts++, RETRY_MS.length - 1)] ?? 30_000);
      }
      return;
    }
    this.attempts = 0;
    this.stored = draft;
    const dirty = this.isDirty();
    this.update({
      status: dirty ? "dirty" : "saved",
      revision: result.revision,
      savedAt: result.savedAt,
    });
    this.options.onUnsaved?.(dirty ? this.draft : null, result.revision);
  }

  /** Другая вкладка сохранила новую редакцию, а здесь есть правки. */
  markConflict() {
    clearTimeout(this.timer);
    this.update({ status: "conflict", error: { code: "CONFLICT", detail: "revision" } });
  }

  /** Принимает версию сервера вместо локальной. */
  reset(draft: DocumentDraft, revision: number, savedAt: string) {
    clearTimeout(this.timer);
    this.draft = draft;
    this.stored = draft;
    this.explicit = false;
    this.options.onUnsaved?.(null, revision);
    this.update({ status: "saved", revision, savedAt, error: null });
  }

  /** Страница закрывается: отправляем последнее сохранение и прекращаем повторы. */
  dispose() {
    clearTimeout(this.timer);
    if (this.isDirty()) void this.run();
  }
}
