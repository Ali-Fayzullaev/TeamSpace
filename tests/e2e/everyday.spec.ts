import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createAccount, createWorkspace, join, openAs, rpc, select, type Account } from "./api";

test.use({ storageState: { cookies: [], origins: [] } });

const REALTIME = { timeout: 20_000 };

function ok<T>(result: { status: number; body: unknown }): T {
  if (result.status >= 400) throw new Error(JSON.stringify(result.body));
  return result.body as T;
}

async function setup() {
  const [owner, member] = await Promise.all([
    createAccount("day", "Мария Рогова"),
    createAccount("day", "Илья Котов"),
  ]);
  const workspace = await createWorkspace(owner, "Каждый день");
  await join(owner, workspace.id, member);
  const [general] = await select<{ id: string }>(
    owner,
    `channels?select=id&kind=eq.general&workspace_id=eq.${workspace.id}`,
  );
  const direct = ok<string>(
    await rpc(owner, "open_direct", { p_workspace: workspace.id, p_user: member.id }),
  );
  return { owner, member, workspace, general: general!.id, direct, base: `/w/${workspace.slug}` };
}

const say = async (account: Account, channel: string, body: string, parent: string | null = null) =>
  ok<string>(
    await rpc(account, "send_message", {
      p_channel: channel,
      p_parent: parent,
      p_body: body,
      p_client_id: randomUUID(),
    }),
  );

const feed = (page: Page) => page.getByRole("log").first();
const message = (page: Page, text: string) =>
  feed(page).getByRole("article").filter({ hasText: text });
const pinned = (page: Page) => page.getByRole("button", { name: /^Закреплённое сообщение/ });
const online = (page: Page) =>
  expect(page.locator("[data-connection=online]")).toBeVisible(REALTIME);

async function choose(page: Page, text: string, action: string) {
  const item = message(page, text).last();
  await item.hover();
  await item.getByRole("button", { name: "Действия с сообщением" }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

test("ответ с цитатой: отмена, отправка, переход к сообщению и правка исходного", async ({
  page,
}) => {
  const { owner, member, general, base } = await setup();
  const source = await say(member, general, "Берём синий макет?");
  // Исходное сообщение уходит далеко за пределы загруженной ленты.
  await say(owner, general, "Ниже много сообщений");
  await openAs(page, owner, `${base}/chat/${general}`);
  await online(page);

  const field = page.getByRole("combobox", { name: /^Сообщение в/ });
  await choose(page, "Берём синий макет?", "Ответить");
  await expect(field).toBeFocused();
  await expect(page.getByRole("button", { name: "Отменить ответ" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Отменить ответ" })).toHaveCount(0);

  await choose(page, "Берём синий макет?", "Ответить");
  await expect(field).toBeFocused();
  await page.keyboard.type("Да, его");
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect(page.getByRole("button", { name: "Отменить ответ" })).toHaveCount(0);
  const quote = message(page, "Да, его").getByRole("button", { name: /^Ответ на сообщение/ });
  await expect(quote).toHaveAccessibleName("Ответ на сообщение: Илья Котов Берём синий макет?");
  await expect
    .poll(() => select(owner, `messages?select=body,parent_id&quote_id=eq.${source}`))
    .toEqual([{ body: "Да, его", parent_id: null }]);
  // Автор исходного сообщения узнаёт об ответе.
  await expect
    .poll(() => select(member, `notifications?select=kind&kind=eq.reply`))
    .toHaveLength(1);

  await quote.click();
  await expect(feed(page).locator(`[data-message="${source}"]`)).toHaveClass(/bg-primary\/10/);

  // Правка и удаление исходного сообщения видны и в цитате.
  ok(
    await rpc(member, "edit_message", {
      p_message: source,
      p_expected_revision: 1,
      p_body: "Берём зелёный макет?",
    }),
  );
  await expect(quote).toHaveAccessibleName(/Берём зелёный макет\?/, REALTIME);
  ok(await rpc(member, "hide_message", { p_message: source }));
  await expect(quote).toHaveAccessibleName(/Сообщение удалено/, REALTIME);
});

test("цитата ведёт к сообщению, которого нет в загруженной ленте", async ({ page }) => {
  const { owner, member, general, base } = await setup();
  const source = await say(member, general, "Самое первое");
  for (let start = 0; start < 70; start += 10) {
    await Promise.all(
      Array.from({ length: 10 }, (_, index) => say(owner, general, `Строка ${start + index}`)),
    );
  }
  ok(
    await rpc(owner, "send_message", {
      p_channel: general,
      p_parent: null,
      p_body: "Вернёмся к началу",
      p_client_id: randomUUID(),
      p_uploads: [],
      p_quote: source,
    }),
  );
  await openAs(page, owner, `${base}/chat/${general}`);
  await expect(message(page, "Вернёмся к началу")).toBeInViewport();
  await expect(feed(page).locator(`[data-message="${source}"]`)).toHaveCount(0);
  await message(page, "Вернёмся к началу")
    .getByRole("button", { name: /^Ответ на/ })
    .click();
  await expect(feed(page).locator(`[data-message="${source}"]`)).toBeInViewport();
  await page.getByRole("button", { name: /^К последним/ }).click();
  await expect(message(page, "Вернёмся к началу")).toBeInViewport();
});

test("закреплённые сообщения общие для всех, кто видит чат", async ({ page, browser }) => {
  const { owner, member, general, base } = await setup();
  await say(owner, general, "Созвон в десять");
  await say(owner, general, "Пароль от Wi-Fi на доске");
  const second = await browser.newContext();
  const other = await second.newPage();
  await Promise.all([
    openAs(page, owner, `${base}/chat/${general}`),
    openAs(other, member, `${base}/chat/${general}`),
  ]);
  await Promise.all([online(page), online(other)]);

  await choose(page, "Созвон в десять", "Закрепить");
  await expect(pinned(page)).toHaveAccessibleName(/Созвон в десять/);
  await expect(pinned(other)).toHaveAccessibleName(/Созвон в десять/, REALTIME);
  await choose(page, "Пароль от Wi-Fi", "Закрепить");
  await expect(pinned(page)).toHaveAccessibleName(/1 из 2.*Пароль от Wi-Fi/);

  // Нажатие ведёт к сообщению и показывает следующее закреплённое.
  await pinned(page).click();
  await expect(message(page, "Пароль от Wi-Fi")).toHaveClass(/bg-primary\/10/);
  await expect(pinned(page)).toHaveAccessibleName(/2 из 2.*Созвон в десять/);

  await page.getByRole("button", { name: "Открепить сообщение" }).click();
  await expect(pinned(page)).toHaveAccessibleName(/^Закреплённое сообщение Пароль от Wi-Fi/);
  await expect(pinned(other)).toHaveAccessibleName(
    /^Закреплённое сообщение Пароль от Wi-Fi/,
    REALTIME,
  );
  await choose(page, "Пароль от Wi-Fi", "Открепить");
  await expect(pinned(page)).toHaveCount(0);
  await expect(pinned(other)).toHaveCount(0, REALTIME);
  await second.close();
});

test("закреплённый чат стоит первым только у того, кто его закрепил", async ({
  page,
  isMobile,
}) => {
  const { owner, member, general, direct, base } = await setup();
  await say(owner, general, "Старое сообщение");
  await say(member, direct, "Новое сообщение");
  await openAs(page, owner, `${base}/chat`);
  const rows = page.getByRole("navigation", { name: "Чаты" }).getByRole("link");
  await expect(rows.first()).toContainText("Илья Котов");
  if (isMobile) {
    // На телефоне правой кнопки нет: закрепление есть в самом чате.
    await rows.nth(1).click();
    await page.getByRole("button", { name: "Действия с каналом" }).click();
  } else await rows.nth(1).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Закрепить чат" }).click();
  await expect
    .poll(() => select(owner, `channel_pins?select=channel_id`))
    .toEqual([{ channel_id: general }]);
  if (isMobile) await page.getByRole("link", { name: "К списку чатов" }).click();
  await expect(rows.nth(1)).toContainText("Илья Котов");
  await expect(rows.first().getByRole("img", { name: "Закреплён" })).toHaveCount(
    // Общий канал уже прочитан, поэтому вместо счётчика виден значок.
    1,
  );
  expect(await select(member, `channel_pins?select=channel_id`)).toEqual([]);
  await page.reload();
  await expect(rows.nth(1)).toContainText("Илья Котов");

  if (isMobile) return;
  await rows.first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Открепить чат" }).click();
  await expect(rows.first()).toContainText("Илья Котов");
});

test("галочки в личной переписке: отправлено, затем прочитано", async ({
  page,
  browser,
  isMobile,
}) => {
  const { owner, member, general, direct, base } = await setup();
  await openAs(page, owner, `${base}/chat/${direct}`);
  await online(page);
  await page.getByRole("combobox", { name: /получатель: Илья Котов/ }).fill("Смета готова");
  await page.getByRole("button", { name: "Отправить" }).click();
  const mine = message(page, "Смета готова");
  await expect(mine.getByText("Отправлено")).toBeAttached();

  const second = await browser.newContext();
  const other = await second.newPage();
  await openAs(other, member, `${base}/chat/${direct}`);
  await expect(message(other, "Смета готова")).toBeVisible();
  await expect(mine.getByText("Прочитано")).toBeAttached(REALTIME);
  if (!isMobile) {
    const row = page
      .getByRole("navigation", { name: "Чаты" })
      .getByRole("link", { name: /Илья Котов/ });
    await expect(row.getByText("Прочитано")).toBeAttached();
  }
  // У чужих сообщений и в каналах галочек нет.
  await expect(other.locator("[data-receipt]")).toHaveCount(0);
  await say(owner, general, "Всем привет");
  await page.goto(`${base}/chat/${general}`);
  await expect(message(page, "Всем привет")).toBeVisible();
  await expect(feed(page).locator("[data-receipt]")).toHaveCount(0);
  await second.close();
});

/** Подмена системных уведомлений: проверяем, что и когда страница просит показать. */
async function fakeAlerts(page: Page) {
  await page.addInitScript(() => {
    const scope = window as unknown as { alerts: unknown[]; away: boolean };
    scope.alerts = [];
    scope.away = false;
    document.hasFocus = () => !scope.away;
    class FakeNotification {
      static permission = sessionStorage.getItem("fake-permission") ?? "default";
      static async requestPermission() {
        FakeNotification.permission = "granted";
        sessionStorage.setItem("fake-permission", "granted");
        return "granted";
      }
      onclick: (() => void) | null = null;
      constructor(
        readonly title: string,
        readonly options: { body: string },
      ) {
        scope.alerts.push(this);
      }
      close() {}
    }
    Object.defineProperty(window, "Notification", { value: FakeNotification });
  });
}

test("уведомления браузера: включение, фон, переход по нажатию и выключение", async ({
  page,
  isMobile,
}) => {
  const { owner, member, general, direct, base } = await setup();
  await fakeAlerts(page);
  await openAs(page, owner, `${base}/chat`);
  await online(page);
  const offer = page.getByRole("button", { name: "Включить" });
  if (isMobile) {
    // Телефонные браузеры не показывают уведомления обычных страниц.
    await expect(offer).toHaveCount(0);
    return;
  }
  await offer.click();
  await expect(offer).toHaveCount(0);

  type Scope = {
    alerts: { title: string; options: { body: string }; onclick: () => void }[];
    away: boolean;
  };
  const away = (value: boolean) =>
    page.evaluate((next) => {
      (window as unknown as Scope).away = next;
    }, value);
  const alerts = () =>
    page.evaluate(() =>
      (window as unknown as Scope).alerts.map((item) => [item.title, item.options.body]),
    );

  // Человек смотрит на TeamSpace: счётчик меняется, но поверх окон ничего не всплывает.
  await say(member, direct, "Первое");
  await expect(page.getByRole("link", { name: /Илья Котов.*Первое/ })).toBeVisible(REALTIME);
  await page.waitForTimeout(1000);
  expect(await alerts()).toEqual([]);

  await away(true);
  await say(member, direct, "Второе");
  await expect
    .poll(alerts, REALTIME)
    .toEqual([["Илья Котов пишет вам лично, 2 сообщения", "Второе"]]);
  // Обычное сообщение канала не беспокоит, упоминание — да.
  await say(member, general, "Просто текст");
  await say(member, general, `<@${owner.id}> посмотри`);
  await expect.poll(alerts, REALTIME).toHaveLength(2);
  expect((await alerts())[1]).toEqual([
    expect.stringContaining("Илья Котов упоминает вас"),
    "@Мария Рогова посмотри",
  ]);
  await page.evaluate(() => (window as unknown as Scope).alerts[1]?.onclick());
  await expect(page).toHaveURL(new RegExp(`/chat/${general}\\?message=`));

  await page.goto(`${base}/settings?tab=notifications`);
  const toggle = page.getByRole("switch", { name: "Уведомления на рабочем столе" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await online(page);
  await away(true);
  await say(member, general, `<@${owner.id}> ещё раз`);
  await expect(page.getByRole("link", { name: /Уведомления/ }).first()).toBeVisible();
  await page.waitForTimeout(2500);
  expect(await alerts()).toEqual([]);
});
