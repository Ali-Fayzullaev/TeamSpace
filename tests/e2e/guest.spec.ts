import { expect, test, type Page } from "@playwright/test";
import { apiUrl, createAccount, createInvite, createWorkspace, png, rpc, select, sql } from "./api";
import type { Account } from "./api";
import { call, readStatus } from "./global-setup";

test.use({ storageState: { cookies: [], origins: [] } });

const REALTIME = { timeout: 20_000 };
const { PUBLISHABLE_KEY } = readStatus();
const enter = (page: Page) =>
  page.getByRole("button", { name: "Попробовать без регистрации" }).first();

/** Гость через API: тот же анонимный вход, что и у кнопки. */
async function guest(): Promise<Account & { slug: string; channel: string; workspace: string }> {
  const { status, body } = await call(apiUrl("/auth/v1/signup"), {
    method: "POST",
    headers: { apikey: PUBLISHABLE_KEY },
    json: {},
  });
  expect(status).toBe(200);
  const session = body as { access_token: string; user: { id: string } };
  const account = { email: "", id: session.user.id, token: session.access_token };
  const started = await rpc(account, "start_guest", {});
  const [place] = started.body as { slug: string; channel_id: string }[];
  const [workspace] = await select<{ id: string }>(account, "workspaces?select=id");
  return { ...account, slug: place!.slug, channel: place!.channel_id, workspace: workspace!.id };
}

test("гость без почты проходит путь от сообщения до «Готово»", async ({ page }) => {
  await page.goto("/");
  await expect(enter(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Создать аккаунт" })).toHaveCount(0);
  await enter(page).click();

  await expect(page).toHaveURL(/\/w\/demo-[0-9a-f]{12}\/chat\//);
  const feed = page.getByRole("log").first();
  const message = (text: string) => feed.getByRole("article").filter({ hasText: text });
  await expect(message("Макет главной страницы готов")).toContainText("Готово");

  // Первый шаг виден без наведения. Подсказку можно закрыть, кнопка остаётся.
  const letter = message("не хватает адреса доставки");
  const create = letter.getByRole("button", { name: "Создать задачу" });
  await expect(create).toHaveCSS("opacity", "1");
  await expect(page.getByText("Превратите это сообщение в задачу")).toHaveCount(1);
  await letter.getByRole("button", { name: "Закрыть подсказку" }).click();
  await expect(page.getByText("Превратите это сообщение в задачу")).toHaveCount(0);
  await expect(page.getByText("Уведомления, когда вкладка в фоне")).toHaveCount(0);

  await create.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Название")).toHaveValue(
    "В письме о заказе не хватает адреса доставки",
  );
  await dialog.getByRole("button", { name: "Создать задачу" }).click();
  await expect(dialog).toHaveCount(0);

  // Карточка появилась под сообщением, следующий шаг уже в фокусе.
  const status = letter.getByRole("button", { name: /^Статус WEB-11/ });
  await expect(status).toContainText("К работе");
  await expect(status).toBeFocused();
  await expect(create).toHaveCount(0);
  await expect(page.locator("[data-connection=online]")).toBeVisible(REALTIME);

  // Сбой связи: понятная ошибка не исчезает, повтор доводит дело до конца.
  await page.route("**/rpc/move_task", (route) => route.abort());
  await status.click();
  await page.getByRole("menuitem", { name: "Готово" }).click();
  const failure = page.getByRole("status").filter({ hasText: "Статус не изменён" });
  await expect(failure).toBeVisible();
  await expect(status).toContainText("К работе");
  await page.unroute("**/rpc/move_task");
  await failure.getByRole("button", { name: "Повторить" }).click();
  await expect(failure).toHaveCount(0);
  await expect(status).toContainText("Готово");
  // Подпись меняется сразу, а кнопка оживает, когда база подтвердила статус.
  await expect(status).toBeEnabled();

  const chat = page.url();
  await letter.getByRole("link", { name: /WEB-11/ }).click();
  await expect(page).toHaveURL(/\/tasks\//);
  await expect(page.getByRole("combobox", { name: "Статус" })).toHaveValue("done");
  await page.goto(chat);
  await expect(status).toContainText("Готово");

  // Повторное нажатие на главной возвращает в то же пространство.
  const slug = new URL(chat).pathname.split("/")[2];
  await page.goto("/");
  await enter(page).click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/chat/`));
});

test("вход гостя: чат грузится один раз, назад, выход и новый вход работают", async ({ page }) => {
  const chats: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/\/chat\/[0-9a-f-]{36}$/.test(url.pathname) && url.searchParams.has("_rsc")) {
      chats.push(url.pathname);
    }
  });
  // Вход длится заметное время: на кнопке видно, что происходит, и ширина её не прыгает.
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/rpc/start_guest", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  await expect(enter(page)).toBeEnabled();
  const before = await enter(page).boundingBox();
  await enter(page).click();
  const waiting = page.getByRole("button", { name: "Готовим пример…" });
  await expect(waiting).toBeDisabled();
  await expect(waiting).toHaveCSS("opacity", "1");
  expect((await waiting.boundingBox())?.width).toBe(before?.width);
  release();
  const letter = page.getByRole("article").filter({ hasText: "не хватает адреса доставки" });
  await expect(letter).toBeVisible();
  await expect(page.locator("[data-connection=online]").first()).toBeAttached(REALTIME);
  expect(chats).toHaveLength(1);
  const first = new URL(page.url()).pathname;

  // «Назад» возвращает рабочую кнопку, а она — в то же пространство.
  await page.goBack();
  await expect(enter(page)).toBeEnabled();
  await enter(page).click();
  await expect(page).toHaveURL(new RegExp(`${first}$`));
  await expect(letter).toBeVisible();

  // После выхода прежнее пространство закрыто, новый вход открывает другое.
  await page.getByRole("button", { name: /^Меню профиля/ }).click();
  await page.getByRole("menuitem", { name: "Выйти из демо" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(enter(page)).toBeEnabled();
  await enter(page).click();
  await expect(page).toHaveURL(/\/w\/demo-[0-9a-f]{12}\/chat\//);
  await expect(letter).toBeVisible();
  const second = new URL(page.url()).pathname;
  expect(second.split("/")[2]).not.toBe(first.split("/")[2]);
  await page.goto(first);
  await expect(page.getByRole("heading", { name: "Материал недоступен" })).toBeVisible();
});

test("кнопка гостя видна сразу, ещё до загрузки скриптов", async ({ browser }) => {
  // Без скриптов видно только то, что пришло в самой странице, а не дополнилось позже.
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const path of ["/", "/login"]) {
    await page.goto(path);
    await expect(enter(page), path).toBeVisible();
    await expect(enter(page), path).toHaveCSS("opacity", "1");
  }
  await context.close();
});

test("неудачный вход гостя: понятная ошибка, затем повтор", async ({ page }) => {
  await page.route("**/auth/v1/signup**", (route) =>
    route.fulfill({
      status: 422,
      json: { code: 422, error_code: "anonymous_provider_disabled", msg: "disabled" },
    }),
  );
  await page.goto("/login");
  await enter(page).click();
  await expect(page.getByText("Не удалось открыть демо.")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);

  await page.unroute("**/auth/v1/signup**");
  await enter(page).click();
  await expect(page).toHaveURL(/\/w\/demo-/);
});

test("вход гостя со страницы входа, лишних действий в интерфейсе нет", async ({ page }) => {
  // Приглашённому аккаунт нужен, остальным без почтового сервера регистрироваться незачем.
  await page.goto("/login?next=%2Finvite");
  await expect(page.getByRole("link", { name: "Зарегистрироваться" })).toBeVisible();
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Зарегистрироваться" })).toHaveCount(0);
  await enter(page).click();
  await expect(page).toHaveURL(/\/w\/demo-/);
  await expect(page.getByRole("combobox", { name: /^Сообщение в/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Прикрепить файл" })).toHaveCount(0);

  const base = new URL(page.url()).pathname.split("/").slice(0, 3).join("/");
  await page.goto(`${base}/members`);
  await expect(page.getByText("Ева Соколова", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Приглашения по ссылке" })).toHaveCount(0);
  await page.goto(`${base}/settings`);
  await expect(page.getByRole("heading", { name: "Внешний вид" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Безопасность" })).toHaveCount(0);
  await page.goto("/workspaces");
  await expect(page.getByRole("heading", { name: "Это демо" })).toBeVisible();
  await expect(page.getByLabel("Название")).toHaveCount(0);
});

test("запреты гостя держит сервер, а не интерфейс", async () => {
  const [first, second, owner] = await Promise.all([
    guest(),
    guest(),
    createAccount("guest", "Ольга Ветрова"),
  ]);
  const forbidden = { message: "FORBIDDEN" };

  // Изоляция: второй гость не видит и не меняет первое пространство.
  expect(await select(second, `workspaces?select=id&id=eq.${first.workspace}`)).toEqual([]);
  expect(await select(second, `messages?select=id&channel_id=eq.${first.channel}`)).toEqual([]);
  const foreign = await rpc(second, "send_message", {
    p_channel: first.channel,
    p_parent: null,
    p_body: "Чужой",
    p_client_id: crypto.randomUUID(),
  });
  expect(foreign.body).toMatchObject({ message: "NOT_FOUND" });

  const usual = await createWorkspace(owner, "Обычное");
  const { token } = await createInvite(owner, usual.id);
  expect((await rpc(first, "accept_invite", { p_token: token })).body).toMatchObject(forbidden);
  expect(
    (await rpc(first, "create_invite", { p_workspace: first.workspace, p_role: "member" })).body,
  ).toMatchObject(forbidden);

  const files = apiUrl("/functions/v1/attachments");
  const headers = {
    apikey: PUBLISHABLE_KEY,
    authorization: `Bearer ${first.token}`,
    "x-file-name": "a.png",
  };
  for (const path of [`upload?channel=${first.channel}`, "avatar"]) {
    const sent = await fetch(`${files}/${path}`, { method: "POST", headers, body: png() });
    expect(sent.status, path).toBe(403);
  }

  for (const change of [
    { email: "guest-change@example.test" },
    { password: "long-password-123" },
    { email: "guest-change@example.test", password: "long-password-123" },
  ]) {
    const changed = await call(apiUrl("/auth/v1/user"), {
      method: "PUT",
      headers: { apikey: PUBLISHABLE_KEY, authorization: `Bearer ${first.token}` },
      json: change,
    });
    expect(changed.status, JSON.stringify(change)).toBeGreaterThanOrEqual(400);
  }
  expect(
    sql(
      `select is_anonymous, email is null, coalesce(email_change, '') = '', coalesce(encrypted_password, '') = ''
       from auth.users where id = '${first.id}'`,
    ),
  ).toBe("t|t|t|t");
});

test("на телефоне всё, что нажимают, не меньше 44 px", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Размер под палец нужен только на сенсорном экране");
  await page.goto("/login");
  await enter(page).click();
  await expect(page.getByText("Превратите это сообщение в задачу")).toBeVisible();
  const chat = new URL(page.url()).pathname;
  const base = chat.split("/").slice(0, 3).join("/");
  for (const path of [chat, "today", "my-tasks", "inbox", "projects/WEB", "docs", "settings"]) {
    await page.goto(path.startsWith("/") ? path : `${base}/${path}`);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect(page.locator("main [aria-busy=true]")).toHaveCount(0);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("a[href], button, select, summary")]
        .filter((node) => {
          const box = node.getBoundingClientRect();
          // Ссылка, растянутая на всю карточку, и переход к содержимому с клавиатуры не в счёт.
          const stretched = getComputedStyle(node, "::after").position === "absolute";
          return (
            node.checkVisibility({ visibilityProperty: true }) &&
            box.width > 2 &&
            !stretched &&
            node.getAttribute("href") !== "#content" &&
            Math.min(box.width, box.height) < 43.5
          );
        })
        .map((node) => node.getAttribute("aria-label") ?? node.textContent),
    );
    expect(small, path).toEqual([]);
  }
});
