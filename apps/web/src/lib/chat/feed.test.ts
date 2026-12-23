import { describe, expect, it, vi } from "vitest";
import { MessageFeed, compareMessages, type FeedApi } from "./feed";
import type { MessageView } from "./types";

const message = (index: number, patch: Partial<MessageView> = {}): MessageView => ({
  id: `m${String(index).padStart(4, "0")}`,
  channel_id: "c",
  parent_id: null,
  author_id: "u",
  reply_to_user_id: null,
  body: `текст ${index}`,
  client_id: `k${index}`,
  reply_count: 0,
  revision: 1,
  edited_at: null,
  deleted_at: null,
  moderated: false,
  created_at: `2026-12-22T10:00:00.${String(index).padStart(6, "0")}+00:00`,
  reactions: [],
  attachments: [],
  task: null,
  quote: null,
  pinned_at: null,
  ...patch,
});

function fakeApi(store: MessageView[]): FeedApi {
  return {
    async byIds(ids) {
      return store.filter((row) => ids.includes(row.id));
    },
    async page({ before, after, limit }) {
      const rows = store.filter(
        (row) =>
          (!before || compareMessages(row, before) < 0) &&
          (!after || compareMessages(row, after) > 0),
      );
      return after ? rows.slice(0, limit) : rows.slice(-limit);
    },
  };
}

const range = (count: number) => Array.from({ length: count }, (_, index) => message(index));
const numbers = (feed: MessageFeed) =>
  feed.getState().items.map((item) => Number(item.id.slice(1)));

describe("MessageFeed", () => {
  it("загружает последние 50 и догружает предыдущие без пропусков", async () => {
    const feed = new MessageFeed(fakeApi(range(120)), "c", null);
    await feed.open();
    expect(numbers(feed)).toEqual(
      range(120)
        .slice(70)
        .map((_, index) => index + 70),
    );
    await feed.loadOlder();
    await feed.loadOlder();
    expect(numbers(feed)).toHaveLength(120);
    expect(feed.getState().hasOlder).toBe(false);
  });

  it("не даёт запоздавшему ответу вернуть старый текст", async () => {
    const store = range(1);
    const api = fakeApi(store);
    const feed = new MessageFeed(api, "c", null);
    await feed.open();
    let release: (rows: MessageView[]) => void = () => {};
    vi.spyOn(api, "byIds").mockImplementationOnce(() => new Promise((done) => (release = done)));
    const slow = feed.refresh(["m0000"]);
    store[0] = message(0, { body: "новый", revision: 2 });
    await feed.refresh(["m0000"]);
    release([message(0, { body: "старый" })]);
    await slow;
    expect(feed.getState().items[0]?.body).toBe("новый");
  });

  it("открывает старое сообщение и считает новые, не подмешивая их", async () => {
    const store = range(200);
    const feed = new MessageFeed(fakeApi(store), "c", null);
    await feed.open(message(50));
    expect(numbers(feed)[0]).toBe(25);
    expect(numbers(feed).at(-1)).toBe(75);
    feed.handle({ type: "message", id: "m0200", channelId: "c", parentId: null, inserted: true });
    expect(feed.getState()).toMatchObject({ missed: 1, hasNewer: true });
    await feed.loadNewer();
    expect(numbers(feed).at(-1)).toBe(125);
  });

  it("после обрыва связи получает пропущенные сообщения и правки", async () => {
    const store = range(60);
    const feed = new MessageFeed(fakeApi(store), "c", null);
    await feed.open();
    await feed.loadOlder();
    store[2] = message(2, { body: "", deleted_at: "2026-12-22T11:00:00+00:00" });
    store.push(message(60));
    await feed.resync();
    expect(numbers(feed)).toHaveLength(61);
    expect(feed.getState().items[2]?.deleted_at).not.toBeNull();
  });

  it("при большом пропуске не оставляет дыру в середине", async () => {
    const store = range(60);
    const feed = new MessageFeed(fakeApi(store), "c", null);
    await feed.open();
    store.push(...range(200).slice(60));
    await feed.resync();
    expect(numbers(feed)[0]).toBe(150);
    expect(feed.getState().hasOlder).toBe(true);
  });

  it("ветка не принимает сообщения канала", async () => {
    const store = [message(0), message(1, { parent_id: "m0000" })];
    const api = fakeApi(store);
    api.page = async () => store.filter((row) => row.parent_id === "m0000");
    const feed = new MessageFeed(api, "c", "m0000");
    await feed.open();
    store.push(message(2));
    await feed.refresh(["m0002", "m0000"]);
    expect(numbers(feed)).toEqual([1]);
    expect(feed.getState().root?.id).toBe("m0000");
  });

  it("правка исходного сообщения обновляет ответ, где оно процитировано", async () => {
    const quote = { id: "far", author_id: "u", body: "было", deleted: false, file: null };
    const store = [message(1, { quote }), message(2)];
    const api = fakeApi(store);
    const feed = new MessageFeed(api, "c", null);
    await feed.open();
    store[0] = message(1, { quote: { ...quote, body: "стало" } });
    const byIds = vi.spyOn(api, "byIds");
    feed.handle({ type: "message", id: "far", channelId: "c", parentId: null, inserted: false });
    await vi.waitFor(() => expect(feed.getState().items[0]?.quote?.body).toBe("стало"));
    expect(byIds.mock.calls[0]?.[0]).not.toContain("m0002");
  });
});
