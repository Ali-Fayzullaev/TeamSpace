import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  callFunction,
  createAccount,
  createWorkspace,
  join,
  openAs,
  png,
  rpc,
  select,
  type Account,
} from "./api";

test.use({ storageState: { cookies: [], origins: [] } });

const REALTIME = { timeout: 20_000 };
const code = (result: { body: unknown }) => (result.body as { message?: string }).message;

/** Владелец — посторонний для переписки Анны и Бориса. */
async function setup() {
  const [owner, anna, boris] = await Promise.all([
    createAccount("dm", "Ольга Владелец"),
    createAccount("dm", "Анна Ветрова"),
    createAccount("dm", "Борис Громов"),
  ]);
  const workspace = await createWorkspace(owner, "Личное");
  await join(owner, workspace.id, anna);
  await join(owner, workspace.id, boris);
  return { owner, anna, boris, workspace, base: `/w/${workspace.slug}` };
}

async function openDirect(account: Account, workspaceId: string, peer: Account) {
  const result = await rpc(account, "open_direct", { p_workspace: workspaceId, p_user: peer.id });
  if (result.status >= 400) throw new Error(`openDirect: ${JSON.stringify(result.body)}`);
  return result.body as string;
}

async function say(account: Account, channel: string, body: string) {
  const result = await rpc(account, "send_message", {
    p_channel: channel,
    p_parent: null,
    p_body: body,
    p_client_id: randomUUID(),
  });
  if (result.status >= 400) throw new Error(`say: ${JSON.stringify(result.body)}`);
  return result.body as string;
}

const composer = (page: Page, name: string) =>
  page.getByRole("combobox", { name: `Сообщение, получатель: ${name}` });
const feed = (page: Page, name: string) =>
  page.getByRole("log", { name: `Сообщения переписки: ${name}` });

test("переписка двоих: от участников до ответа, входящие и «печатает»", async ({
  page,
  browser,
}) => {
  const { owner, anna, boris, base } = await setup();
  const [second, third] = await Promise.all([browser.newContext(), browser.newContext()]);
  const [borisPage, ownerPage] = await Promise.all([second.newPage(), third.newPage()]);
  // Всё, что сервер присылает владельцу: в этих кадрах не должно быть следов чужой переписки.
  const frames: string[] = [];
  ownerPage.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => frames.push(payload.toString())),
  );
  await Promise.all([
    openAs(page, anna, `${base}/members`),
    openAs(borisPage, boris, `${base}/inbox`),
    openAs(ownerPage, owner, `${base}/members`),
  ]);
  for (const view of [borisPage, ownerPage]) {
    await expect(view.locator("[data-connection=online]")).toBeVisible(REALTIME);
  }

  await page.getByRole("button", { name: "Написать: Борис Громов" }).click();
  await expect(page.getByRole("heading", { name: "Борис Громов" }).first()).toBeVisible();
  await expect(page.getByText("видите только вы двое").first()).toBeVisible();
  const channel = page.url().split("/chat/")[1] ?? "";
  await composer(page, "Борис Громов").fill("Секрет про премию");
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect(feed(page, "Борис Громов").getByText("Секрет про премию")).toBeVisible();

  const entry = borisPage.getByRole("link", { name: /Анна Ветрова пишет вам лично/ });
  await expect(entry).toBeVisible(REALTIME);
  await entry.click();
  await expect(feed(borisPage, "Анна Ветрова").getByText("Секрет про премию")).toBeVisible();
  // Прочтение переписки закрывает и запись во входящих.
  await expect
    .poll(async () =>
      select(boris, `notifications?select=id&kind=eq.direct&read_at=is.null`).then((r) => r.length),
    )
    .toBe(0);

  await composer(borisPage, "Анна Ветрова").pressSequentially("Да, вижу", { delay: 40 });
  await expect(page.getByText("Борис Громов печатает…")).toBeVisible(REALTIME);
  await borisPage.getByRole("button", { name: "Отправить" }).click();
  await expect(feed(page, "Борис Громов").getByText("Да, вижу")).toBeVisible(REALTIME);

  // Сигнал в открытый канал доказывает, что подписка владельца жива. Ищем по id: Firefox отдаёт
  // тесту кадры с испорченной кириллицей.
  const [general] = await select<{ id: string }>(owner, `channels?select=id&kind=eq.general`);
  await say(anna, general?.id ?? "", "Всем привет");
  await expect
    .poll(() => frames.some((frame) => frame.includes(general?.id ?? "нет канала")), REALTIME)
    .toBe(true);
  const leaked = frames.filter((frame) => frame.includes(channel) || frame.includes("Секрет"));
  expect(channel).toMatch(/^[0-9a-f-]{36}$/);
  expect(leaked).toEqual([]);

  await ownerPage.goto(`${base}/chat/${channel}`);
  await expect(ownerPage.getByText("Материал недоступен")).toBeVisible();
  await ownerPage.goto(`${base}/search?q=${encodeURIComponent("Секрет")}`);
  await expect(ownerPage.getByRole("heading", { name: "Ничего не найдено" })).toBeVisible();
  await Promise.all([second.close(), third.close()]);
});

test("файл из личной переписки открывает только собеседник", async ({ page }) => {
  const { owner, anna, boris, workspace, base } = await setup();
  const channel = await openDirect(anna, workspace.id, boris);
  await openAs(page, anna, `${base}/chat/${channel}`);
  await page
    .getByLabel("Выбрать файлы")
    .setInputFiles({ name: "ведомость.png", mimeType: "image/png", buffer: png() });
  await expect(page.getByText("ведомость.png")).toBeVisible();
  await expect(page.getByRole("button", { name: "Отправить" })).toBeEnabled();
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect.poll(async () => (await select(boris, "attachments?select=id")).length).toBe(1);
  const [file] = await select<{ id: string }>(boris, "attachments?select=id");
  const id = file?.id;
  expect((await callFunction(boris, "sign", { id, download: false })).status).toBe(200);
  const denied = await callFunction(owner, "sign", { id, download: false });
  expect(denied.status).toBe(404);
  expect(await select(owner, "attachments?select=id")).toEqual([]);
});

test("поиск по имени открывает переписку, уход собеседника её закрывает", async ({ page }) => {
  const { owner, anna, boris, workspace, base } = await setup();
  // Борис открыл чат, но ничего не написал: у Анны его нет в списке, но он открывается.
  const channel = await openDirect(boris, workspace.id, anna);
  await openAs(page, anna, `${base}/today`);
  await page.getByRole("button", { name: "Поиск" }).click();
  await page.getByRole("combobox", { name: "Поиск по пространству" }).fill("громов");
  await expect(page.getByRole("option", { name: /Борис Громов/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/chat/${channel}$`));
  await composer(page, "Борис Громов").fill("Пока ты здесь");
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect(feed(page, "Борис Громов").getByText("Пока ты здесь")).toBeVisible();

  const removed = await rpc(owner, "remove_member", {
    p_workspace: workspace.id,
    p_user: boris.id,
  });
  expect(removed.status).toBeLessThan(300);
  await expect(page.getByText("Собеседник больше не состоит в пространстве.")).toBeVisible(
    REALTIME,
  );
  await expect(feed(page, "Борис Громов").getByText("Пока ты здесь")).toBeVisible();
  const refused = await rpc(anna, "send_message", {
    p_channel: channel,
    p_parent: null,
    p_body: "Ау",
    p_client_id: randomUUID(),
  });
  expect(code(refused)).toBe("FORBIDDEN");
});

test("новая переписка из раздела «Чаты»", async ({ page }) => {
  const { anna, base } = await setup();
  await openAs(page, anna, `${base}/chat`);
  await page
    .getByRole("navigation", { name: "Каналы" })
    .getByRole("button", { name: "Написать человеку" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Личное сообщение" });
  await dialog.getByRole("searchbox", { name: "Кому написать" }).fill("бор");
  await dialog.getByRole("button", { name: /Борис Громов/ }).click();
  await expect(dialog).toBeHidden();
  await expect(composer(page, "Борис Громов")).toBeVisible();
});
