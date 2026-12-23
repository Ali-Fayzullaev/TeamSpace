import { CHAT_LIMITS } from "@teamspace/contracts";
import type { ChatSignal, MessageView } from "./types";

export type FeedCursor = Pick<MessageView, "created_at" | "id">;

export type FeedApi = {
  page(query: { before?: FeedCursor; after?: FeedCursor; limit: number }): Promise<MessageView[]>;
  byIds(ids: string[]): Promise<MessageView[]>;
};

export type FeedState = {
  status: "loading" | "ready" | "error";
  items: MessageView[];
  /** Исходное сообщение ветки. */
  root: MessageView | null;
  hasOlder: boolean;
  /** Лента открыта на старом сообщении, и последние ещё не загружены. */
  hasNewer: boolean;
  /** Новые сообщения, пришедшие, пока загружена старая часть ленты. */
  missed: number;
};

const PAGE = CHAT_LIMITS.pageSize;
const CHUNK = 100;

export function compareMessages(a: FeedCursor, b: FeedCursor): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Лента канала или ветки вне React.
 * События Realtime только сообщают, что перечитать: порядок их доставки не важен.
 * Каждый запрос получает номер, и строка из более раннего запроса не заменяет более позднюю.
 */
export class MessageFeed {
  private state: FeedState = {
    status: "loading",
    items: [],
    root: null,
    hasOlder: false,
    hasNewer: false,
    missed: 0,
  };
  private listeners = new Set<() => void>();
  private request = 0;
  private applied = new Map<string, number>();
  private queued = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private paging = false;

  constructor(
    private readonly api: FeedApi,
    private readonly channelId: string,
    private readonly parentId: string | null,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = () => this.state;

  private update(patch: Partial<FeedState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  /** Возвращает только строки, для которых ещё не применён более поздний запрос. */
  private fresh(rows: MessageView[], request: number): MessageView[] {
    return rows.filter((row) => {
      if ((this.applied.get(row.id) ?? 0) > request) return false;
      this.applied.set(row.id, request);
      return true;
    });
  }

  private merge(rows: MessageView[], request: number, patch: Partial<FeedState> = {}) {
    const items = new Map(this.state.items.map((item) => [item.id, item]));
    for (const row of this.fresh(rows, request)) items.set(row.id, row);
    this.update({ ...patch, items: [...items.values()].sort(compareMessages) });
  }

  private replace(rows: MessageView[], request: number, patch: Partial<FeedState>) {
    const known = new Map(this.state.items.map((item) => [item.id, item]));
    const fresh = new Set(this.fresh(rows, request));
    const items = rows.map((row) => (fresh.has(row) ? row : (known.get(row.id) ?? row)));
    this.update({ status: "ready", missed: 0, ...patch, items: items.sort(compareMessages) });
  }

  /** Последние сообщения либо окрестность указанного. */
  async open(target: MessageView | null = null) {
    const request = ++this.request;
    try {
      const root = this.parentId ? this.api.byIds([this.parentId]) : Promise.resolve([]);
      if (target) {
        const half = PAGE / 2;
        const [older, newer] = await Promise.all([
          this.api.page({ before: target, limit: half }),
          this.api.page({ after: target, limit: half }),
        ]);
        this.replace([...older, target, ...newer], request, {
          hasOlder: older.length === half,
          hasNewer: newer.length === half,
          root: (await root)[0] ?? null,
        });
      } else {
        const [rows, [head]] = await Promise.all([this.api.page({ limit: PAGE }), root]);
        this.replace(rows, request, {
          hasOlder: rows.length === PAGE,
          hasNewer: false,
          root: head ?? null,
        });
      }
    } catch {
      if (this.state.status !== "ready") this.update({ status: "error" });
    }
  }

  private async extend(side: "older" | "newer") {
    const edge = side === "older" ? this.state.items[0] : this.state.items.at(-1);
    const more = side === "older" ? this.state.hasOlder : this.state.hasNewer;
    if (this.paging || !edge || !more) return;
    this.paging = true;
    const request = ++this.request;
    try {
      const rows = await this.api.page({
        [side === "older" ? "before" : "after"]: edge,
        limit: PAGE,
      });
      const full = rows.length === PAGE;
      this.merge(
        rows,
        request,
        side === "older" ? { hasOlder: full } : { hasNewer: full, ...(full ? {} : { missed: 0 }) },
      );
    } catch {
      // Следующая прокрутка повторит запрос.
    } finally {
      this.paging = false;
    }
  }

  loadOlder = () => this.extend("older");
  loadNewer = () => this.extend("newer");

  /** Точечное обновление. Сообщение вне загруженного окна в ленту не добавляется. */
  async refresh(ids: string[]) {
    const request = ++this.request;
    let rows: MessageView[];
    try {
      rows = await this.api.byIds(ids);
    } catch {
      return;
    }
    const root = rows.find((row) => row.id === this.parentId);
    if (root && this.fresh([root], request).length > 0) this.update({ root });
    const { items, hasOlder, hasNewer } = this.state;
    const loaded = new Set(items.map((item) => item.id));
    const oldest = items[0];
    this.merge(
      rows.filter((row) => {
        if (row.channel_id !== this.channelId || row.parent_id !== this.parentId) return false;
        if (loaded.has(row.id)) return true;
        return !hasNewer && !(hasOlder && oldest && compareMessages(row, oldest) < 0);
      }),
      request,
    );
  }

  /** Восстановление после обрыва: новые сообщения и изменения уже загруженных. */
  async resync() {
    if (this.state.status !== "ready") return this.open();
    const request = ++this.request;
    const before = this.state;
    const known = before.items.map((item) => item.id);
    try {
      if (!before.hasNewer) {
        const rows = await this.api.page({ limit: PAGE });
        const newest = before.items.at(-1);
        const first = rows[0];
        const gap = rows.length === PAGE && first && newest && compareMessages(first, newest) > 0;
        if (gap) {
          // Пропущено больше страницы: показываем последнюю страницу, остальное догрузит прокрутка.
          this.replace(rows, request, { hasOlder: true, hasNewer: false });
          return;
        }
        this.merge(rows, request);
        const covered = new Set(rows.map((row) => row.id));
        known.splice(0, known.length, ...known.filter((id) => !covered.has(id)));
      }
      if (this.parentId) known.push(this.parentId);
      for (let start = 0; start < known.length; start += CHUNK) {
        await this.refresh(known.slice(start, start + CHUNK));
      }
    } catch {
      // Повторит следующий опрос или восстановление связи.
    }
  }

  private enqueue(id: string) {
    this.queued.add(id);
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      const ids = [...this.queued];
      this.queued.clear();
      void this.refresh(ids);
    }, 30);
  }

  handle = (signal: ChatSignal) => {
    const has = (id: string) =>
      id === this.parentId || this.state.items.some((item) => item.id === id);
    switch (signal.type) {
      case "resync":
        void this.resync();
        return;
      case "related":
        if (has(signal.messageId)) this.enqueue(signal.messageId);
        return;
      case "task":
        for (const item of [this.state.root, ...this.state.items]) {
          if (item?.task?.id === signal.taskId) this.enqueue(item.id);
        }
        return;
      case "message":
        // Правка или удаление меняют и цитаты этого сообщения.
        for (const item of this.state.items) {
          if (!signal.inserted && item.quote?.id === signal.id) this.enqueue(item.id);
        }
        if (has(signal.id)) this.enqueue(signal.id);
        else if (signal.channelId === this.channelId && signal.parentId === this.parentId) {
          if (this.state.hasNewer) {
            if (signal.inserted) this.update({ missed: this.state.missed + 1 });
          } else this.enqueue(signal.id);
        }
    }
  };
}
