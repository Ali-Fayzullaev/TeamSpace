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
  sql,
  type Account,
} from "./api";

test.use({ storageState: { cookies: [], origins: [] } });

// Чужие изменения приходят через Realtime. При параллельных тестах он отстаёт на секунды;
// скорость доставки измеряется отдельно, без нагрузки.
const REALTIME = { timeout: 20_000 };

const code = (result: { body: unknown }) => (result.body as { message?: string }).message;

async function setup() {
  const [owner, member] = await Promise.all([
    createAccount("chat", "Мария Рогова"),
    createAccount("chat", "Илья Котов"),
  ]);
  const workspace = await createWorkspace(owner, "Студия чатов");
  await join(owner, workspace.id, member);
  const [channel] = await select<{ id: string }>(
    owner,
    `channels?select=id&kind=eq.general&workspace_id=eq.${workspace.id}`,
  );
  if (!channel) throw new Error("Нет общего канала");
  const base = `/w/${workspace.slug}`;
  return {
    owner,
    member,
    workspace,
    channel: channel.id,
    base,
    chat: `${base}/chat/${channel.id}`,
  };
}

async function say(account: Account, channel: string, body: string, parent: string | null = null) {
  const result = await rpc(account, "send_message", {
    p_channel: channel,
    p_parent: parent,
    p_body: body,
    p_client_id: randomUUID(),
  });
  if (result.status >= 400) throw new Error(`say: ${JSON.stringify(result.body)}`);
  return result.body as string;
}

async function createProject(owner: Account, workspaceId: string) {
  const result = await rpc(owner, "create_project", {
    p_workspace: workspaceId,
    p_key: "WEB",
    p_name: "Веб-сайт",
    p_color: "blue",
    p_description: "",
    p_lead: null,
    p_command_key: randomUUID(),
  });
  if (result.status >= 400) throw new Error(JSON.stringify(result.body));
  return result.body as string;
}

const feed = (page: Page) => page.getByRole("log", { name: /^Сообщения канала/ });
const thread = (page: Page) => page.getByRole("complementary", { name: "Ветка" });
const composer = (page: Page) => page.getByRole("combobox", { name: /^Сообщение в/ });
const message = (page: Page, text: string) =>
  feed(page).getByRole("article").filter({ hasText: text });

async function openMenu(page: Page, text: string) {
  const row = message(page, text);
  await row.hover();
  await row.getByRole("button", { name: "Действия с сообщением" }).click();
}

test("A12: повтор после оборванного ответа не создаёт второе сообщение", async ({
  page,
  browser,
}) => {
  const { owner, member, channel, chat } = await setup();
  const context = await browser.newContext();
  const second = await context.newPage();
  await Promise.all([openAs(page, owner, chat), openAs(second, member, chat)]);
  await expect(second.getByRole("heading", { name: "Здесь пока тихо" })).toBeVisible();

  // Сервер принимает сообщение, но ответ до браузера не доходит.
  let cut = false;
  await page.route("**/rest/v1/rpc/send_message", async (route) => {
    if (cut) return route.continue();
    cut = true;
    await route.fetch();
    await route.abort("connectionreset");
  });
  await composer(page).fill("Запускаем в пятницу");
  await page.getByRole("button", { name: "Отправить" }).click();
  const retry = page.getByRole("button", { name: "Повторить" });
  const text = (target: Page) => feed(target).getByText("Запускаем в пятницу");
  // Копия уже могла прийти через Realtime: тогда повторять нечего.
  await expect(retry.or(text(page)).first()).toBeVisible();
  if (await retry.isVisible()) await retry.click({ timeout: 2_000 }).catch(() => {});
  await expect(retry).toHaveCount(0);
  await expect(text(page)).toHaveCount(1);
  await expect(text(second)).toHaveCount(1, REALTIME);
  expect(await select(owner, `messages?select=id&channel_id=eq.${channel}`)).toHaveLength(1);
  await context.close();
});

test("A12: без Realtime повтор отправляется кнопкой с тем же ключом", async ({ page }) => {
  const { owner, channel, chat } = await setup();
  await page.routeWebSocket(/realtime/, () => {});
  await openAs(page, owner, chat);
  const keys: string[] = [];
  await page.route("**/rest/v1/rpc/send_message", async (route) => {
    keys.push((route.request().postDataJSON() as { p_client_id: string }).p_client_id);
    if (keys.length > 1) return route.continue();
    await route.fetch();
    await route.abort("connectionreset");
  });
  await composer(page).fill("Повторяемое сообщение");
  await page.getByRole("button", { name: "Отправить" }).click();
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect(page.getByRole("button", { name: "Повторить" })).toHaveCount(0);
  await expect(message(page, "Повторяемое сообщение")).toHaveCount(1);
  await expect(feed(page).getByText("Повторяемое сообщение")).toHaveCount(1);
  expect(new Set(keys).size).toBe(1);
  expect(keys).toHaveLength(2);
  expect(await select(owner, `messages?select=id&channel_id=eq.${channel}`)).toHaveLength(1);
});

test("A13: ветка, упоминание и реакция", async ({ page, isMobile }) => {
  const { owner, member, channel, chat } = await setup();
  const root = await say(member, channel, "Какой макет берём?");
  await openAs(page, owner, chat);

  await openMenu(page, "Какой макет берём?");
  await page.getByRole("menuitem", { name: "Согласен" }).click();
  const reaction = message(page, "Какой макет берём?").getByRole("button", { name: "Согласен: 1" });
  await expect(reaction).toHaveAttribute("aria-pressed", "true");
  await reaction.click();
  await expect(reaction).toHaveCount(0);

  await openMenu(page, "Какой макет берём?");
  await page.getByRole("menuitem", { name: "Ответить в ветке" }).click();
  const reply = thread(page).getByRole("combobox", { name: "Ответить в ветке" });
  await reply.pressSequentially("Второй, @Иль");
  await page.getByRole("option", { name: "Илья Котов" }).click();
  await expect(reply).toHaveValue("Второй, @Илья Котов ");
  await reply.pressSequentially("проверь");
  await thread(page).getByRole("button", { name: "Отправить" }).click();
  await expect(thread(page).getByRole("log").getByText("@Илья Котов")).toBeVisible();

  await expect
    .poll(() => select(owner, `messages?select=body,parent_id&parent_id=eq.${root}`))
    .toEqual([{ body: `Второй, <@${member.id}> проверь`, parent_id: root }]);
  expect(
    await select(owner, `message_mentions?select=user_id&user_id=eq.${member.id}`),
  ).toHaveLength(1);
  if (isMobile) {
    const box = await thread(page).boundingBox();
    expect(box?.width).toBe(page.viewportSize()?.width);
  }
  await thread(page).getByRole("button", { name: "Закрыть ветку" }).click();
  await expect(
    message(page, "Какой макет берём?").getByRole("button", { name: "Действия с сообщением" }),
  ).toBeFocused();
  await expect(message(page, "Какой макет берём?").getByText("1 ответ")).toBeVisible();
  await expect(feed(page).getByText("проверь")).toHaveCount(0);
});

test("A13: чтение истории не сбивается новыми сообщениями", async ({ page }) => {
  const { owner, member, workspace, channel, chat } = await setup();
  sql(`insert into public.messages (workspace_id, channel_id, author_id, body, client_id, created_at)
    select '${workspace.id}', '${channel}', '${owner.id}', 'История ' || n, gen_random_uuid(),
      now() - interval '1 day' + n * interval '1 minute' from generate_series(1, 120) n`);
  await openAs(page, owner, chat);
  await expect(message(page, "История 120")).toBeInViewport();
  await expect(feed(page).getByRole("article")).toHaveCount(50);

  // Догрузка сохраняет место: сообщение, бывшее первым, остаётся там же.
  await feed(page).evaluate((element) => element.scrollTo({ top: 0 }));
  await expect(feed(page).getByRole("article")).toHaveCount(100);
  const position = (text: string) =>
    feed(page).evaluate((element, value) => {
      const row = [...element.querySelectorAll("[data-message]")].find((item) =>
        item.textContent?.includes(value),
      );
      return Math.round(row?.getBoundingClientRect().top ?? -1);
    }, text);
  await expect(message(page, "История 71")).toBeInViewport();
  const before = await position("История 71");

  await say(member, channel, "Свежая новость");
  const button = page.getByRole("button", { name: "К последним, новых: 1" });
  await expect(button).toBeVisible(REALTIME);
  expect(Math.abs((await position("История 71")) - before)).toBeLessThanOrEqual(1);
  await button.click();
  await expect(message(page, "Свежая новость")).toBeInViewport();
  await expect(button).toHaveCount(0);
});

test("A14: одна задача из сообщения и статус «Готово» в чате", async ({ page }) => {
  const { owner, member, workspace, channel, base, chat } = await setup();
  const project = await createProject(owner, workspace.id);
  const source = await say(member, channel, "На телефоне нет кнопки оформления");
  const args = (title: string) => ({
    p_message: source,
    p_project: project,
    p_title: title,
    p_assignee: null,
    p_due_date: null,
    p_command_key: randomUUID(),
  });
  const race = await Promise.all([
    rpc(owner, "create_task_from_message", args("Первая")),
    rpc(member, "create_task_from_message", args("Вторая")),
  ]);
  type Created = { task_id: string; already_existed: boolean }[];
  const rows = race.map((result) => (result.body as Created)[0]);
  expect(rows[0]?.task_id).toBe(rows[1]?.task_id);
  expect(rows.map((row) => row?.already_existed).sort()).toEqual([false, true]);
  expect(await select(owner, `tasks?select=id&project_id=eq.${project}`)).toHaveLength(1);

  // То же через интерфейс, для другого сообщения.
  await say(member, channel, "Добавить тёмную тему");
  await openAs(page, owner, chat);
  await openMenu(page, "Добавить тёмную тему");
  await page.getByRole("menuitem", { name: "Создать задачу" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Название")).toHaveValue("Добавить тёмную тему");
  await dialog.getByLabel("Исполнитель").selectOption({ label: "Илья Котов" });
  await dialog.getByRole("button", { name: "Создать задачу" }).click();
  const link = message(page, "Добавить тёмную тему").getByRole("link", { name: /WEB-2/ });
  const status = message(page, "Добавить тёмную тему").getByRole("button", {
    name: /^Статус WEB-2/,
  });
  await expect(status).toContainText("К работе");

  const [task] = await select<{ id: string }>(
    owner,
    `tasks?select=id&number=eq.2&project_id=eq.${project}`,
  );
  await rpc(member, "move_task", {
    p_task: task?.id,
    p_status: "done",
    p_before: null,
    p_expected_revision: 1,
  });
  await expect(status).toContainText("Готово", REALTIME);

  await link.click();
  await expect(page).toHaveURL(`${base}/tasks/${task?.id}`);
  const back = page.getByRole("link", { name: "Открыть исходное сообщение" });
  await expect(back).toContainText("Добавить тёмную тему");
  await back.click();
  await expect(page).toHaveURL(/\/chat\/.+\?message=/);
  await expect(message(page, "Добавить тёмную тему")).toBeInViewport();
});

test("A15: принимается только настоящий файл, остатки убираются", async ({ page, isMobile }) => {
  test.skip(isMobile, "Загрузка одинакова на всех ширинах");
  const { owner, member, channel, chat } = await setup();
  await openAs(page, owner, chat);
  const picker = page.getByLabel("Выбрать файлы");
  const files = page.getByRole("list", { name: "Файлы к сообщению" });
  const send = page.getByRole("button", { name: "Отправить" });

  await picker.setInputFiles([
    { name: "макет.png", mimeType: "image/png", buffer: png() },
    { name: "лишний.png", mimeType: "image/png", buffer: png() },
    { name: "подделка.png", mimeType: "image/png", buffer: Buffer.from("<script>1</script>") },
    { name: "большой.png", mimeType: "image/png", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) },
  ]);
  await expect(files.getByText("Можно прикрепить PNG, JPEG, WebP или PDF.")).toBeVisible();
  await expect(files.getByText("Файл больше 10 МБ.")).toBeVisible();
  await expect(files.getByRole("button", { name: "Убрать макет.png" })).toBeVisible();
  await expect(send).toBeDisabled();

  // Отмена во время передачи.
  await page.route("**/attachments/upload*", () => {});
  await picker.setInputFiles({ name: "отмена.png", mimeType: "image/png", buffer: png() });
  await files.getByRole("button", { name: "Отменить загрузку отмена.png" }).click();
  await expect(files.getByText("отмена.png")).toHaveCount(0);
  for (const name of ["лишний.png", "подделка.png", "большой.png"]) {
    await files.getByRole("button", { name: `Убрать ${name}` }).click();
  }
  await composer(page).fill("Новый макет");
  await send.click();
  const image = message(page, "Новый макет").getByRole("img", { name: "макет.png" });
  await expect(image).toBeVisible();
  expect(await image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(64);

  const published = await select<{ id: string }>(owner, "attachments?select=id,name");
  expect(published).toHaveLength(1);
  const outsider = await createAccount("chat", "Чужой Человек");
  const id = published[0]?.id;
  expect((await callFunction(member, "sign", { id })).status).toBe(200);
  expect((await callFunction(outsider, "sign", { id })).status).toBe(404);

  // Файл, убранный из поля ввода, лежит временно. Через сутки его удаляет уборка по расписанию.
  const mine = `uploader_id = '${owner.id}'`;
  const path = sql(`select storage_path from private.pending_uploads where ${mine}`);
  expect(path).not.toBe("");
  const stored = () => sql(`select count(*) from storage.objects where name = '${path}'`);
  expect(stored()).toBe("1");
  sql(`update private.pending_uploads set expires_at = now() where ${mine}`);
  sql("select private.run_maintenance()");
  await expect.poll(stored, { timeout: 20_000 }).toBe("0");
  await expect
    .poll(() => sql(`select count(*) from private.storage_garbage where storage_path = '${path}'`))
    .toBe("0");
  expect(sql(`select count(*) from storage.objects where name like '%/${id}/%'`)).toBe("1");
  expect(await select(owner, `messages?select=id&channel_id=eq.${channel}`)).toHaveLength(1);
});

test("A16: скрытие сообщения с файлом сохраняет ветку и закрывает файл", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Модерация одинакова на всех ширинах");
  const { owner, member, channel, chat } = await setup();
  await openAs(page, member, chat);
  await page
    .getByLabel("Выбрать файлы")
    .setInputFiles({ name: "паспорт.png", mimeType: "image/png", buffer: png() });
  await expect(page.getByRole("button", { name: "Убрать паспорт.png" })).toBeVisible();
  await composer(page).fill("Личные данные клиента");
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect(message(page, "Личные данные клиента").getByRole("img")).toBeVisible();
  const [row] = await select<{ id: string }>(owner, `messages?select=id&channel_id=eq.${channel}`);
  const [file] = await select<{ id: string }>(owner, "attachments?select=id");
  const root = row?.id ?? "";
  await say(owner, channel, "Так нельзя", root);

  await page.context().clearCookies();
  await openAs(page, owner, chat);
  await openMenu(page, "Личные данные клиента");
  await page.getByRole("menuitem", { name: "Скрыть сообщение" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Скрыть" }).click();
  await expect(dialog.getByText("Укажите причину: от 3 символов")).toBeVisible();
  await dialog.getByLabel(/Причина/).fill("Персональные данные");
  await dialog.getByRole("button", { name: "Скрыть" }).click();

  const stub = message(page, "Сообщение скрыто модератором");
  await expect(stub).toBeVisible();
  await expect(feed(page).getByText("Личные данные клиента")).toHaveCount(0);
  await stub.getByRole("button", { name: "1 ответ" }).click();
  await expect(thread(page).getByText("Так нельзя")).toBeVisible();

  expect(await select(member, `messages?select=body&id=eq.${root}`)).toEqual([{ body: "" }]);
  expect((await callFunction(member, "sign", { id: file?.id })).status).toBe(404);
  expect(
    sql(`select safe_metadata ->> 'reason' from private.audit_events where target_id = '${root}'`),
  ).toBe("Персональные данные");
});

test("A27: HTML и опасные ссылки остаются текстом", async ({ page }) => {
  const { owner, member, channel, chat } = await setup();
  const attack = `<img src=x onerror="window.hacked=1"> javascript:window.hacked=1 [жми](javascript:alert(1))`;
  await say(member, channel, attack);
  await say(member, channel, "Безопасно: https://example.com/a?b=1.");
  await openAs(page, owner, chat);
  await expect(message(page, attack)).toBeVisible();
  await expect(message(page, attack).getByRole("link")).toHaveCount(0);
  await expect(message(page, attack).locator("img")).toHaveCount(0);
  const link = message(page, "Безопасно").getByRole("link");
  await expect(link).toHaveAttribute("href", "https://example.com/a?b=1");
  await expect(link).toHaveAttribute("rel", /noopener/);
  expect(await page.evaluate(() => (window as { hacked?: number }).hacked)).toBeUndefined();
});

test("правка, удаление и черновик", async ({ page, isMobile }) => {
  const { owner, base, workspace, chat } = await setup();
  await rpc(owner, "create_channel", {
    p_workspace: workspace.id,
    p_name: "дизайн",
    p_command_key: randomUUID(),
  });
  await openAs(page, owner, chat);
  await composer(page).fill("Первая строка");
  if (isMobile) await page.getByRole("button", { name: "Отправить" }).click();
  else {
    await composer(page).press("Shift+Enter");
    await composer(page).pressSequentially("вторая");
    await composer(page).press("Enter");
  }
  await expect(message(page, "Первая строка")).toBeVisible();
  await expect(composer(page)).toHaveValue("");

  await openMenu(page, "Первая строка");
  await page.getByRole("menuitem", { name: "Изменить" }).click();
  await feed(page).getByRole("combobox", { name: "Текст сообщения" }).fill("Исправлено");
  await feed(page).getByRole("button", { name: "Сохранить" }).click();
  await expect(message(page, "Исправлено")).toContainText("изменено");

  await openMenu(page, "Исправлено");
  await page.getByRole("menuitem", { name: "Удалить" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  await expect(feed(page).getByText("Сообщение удалено")).toBeVisible();

  await composer(page).fill("Недописанный черновик");
  if (isMobile) await page.getByRole("link", { name: "К списку чатов" }).click();
  await page
    .getByRole("navigation", { name: "Чаты" })
    .getByRole("link", { name: "дизайн" })
    .click();
  await expect(page.getByRole("heading", { name: "дизайн", level: 1 })).toBeVisible();
  await page.goto(`${base}/chat/${chat.split("/").at(-1)}`);
  await expect(composer(page)).toHaveValue("Недописанный черновик");
});

test("A04, A05: наблюдатель читает, посторонний не видит канал", async ({ page }) => {
  const { owner, workspace, channel, chat } = await setup();
  const [viewer, outsider] = await Promise.all([
    createAccount("viewer", "Нил Наблюдатель"),
    createAccount("outsider", "Чужой Человек"),
  ]);
  await join(owner, workspace.id, viewer, "viewer");
  await say(owner, channel, "Внутренняя новость");
  const args = { p_channel: channel, p_parent: null, p_body: "x", p_client_id: randomUUID() };
  expect(code(await rpc(viewer, "send_message", args))).toBe("FORBIDDEN");
  expect(code(await rpc(outsider, "send_message", args))).toBe("NOT_FOUND");
  expect(await select(outsider, `messages?select=id&channel_id=eq.${channel}`)).toHaveLength(0);

  await openAs(page, viewer, chat);
  await expect(message(page, "Внутренняя новость")).toBeVisible();
  await expect(page.getByText("Наблюдатель читает канал, но не пишет в него.")).toBeVisible();
  await expect(composer(page)).toHaveCount(0);
  await page.context().clearCookies();
  await openAs(page, outsider, chat);
  await expect(page.getByRole("heading", { name: "Материал недоступен" })).toBeVisible();
});

test("непрочитанные: счётчик, разделитель и сброс", async ({ page }) => {
  const { owner, member, channel, base } = await setup();
  await say(member, channel, "Раз");
  await say(member, channel, "Два");
  await openAs(page, owner, `${base}/projects`);
  await page.getByRole("link", { name: "Чаты" }).filter({ visible: true }).click();
  const channels = page.getByRole("navigation", { name: "Чаты" });
  await expect(channels.getByLabel("2 непрочитанных")).toBeVisible();
  await channels.getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp(channel));
  await expect(feed(page).getByText("Новые", { exact: true })).toBeVisible();
  await expect
    .poll(async () => {
      const rows = (
        await rpc(owner, "list_channels", {
          p_workspace: (await select<{ id: string }>(owner, "workspaces?select=id"))[0]?.id,
        })
      ).body as { unread: number }[];
      return rows[0]?.unread;
    })
    .toBe(0);
});

test("список чатов: последнее сообщение, поиск и действия правой кнопкой", async ({
  page,
  isMobile,
}) => {
  const { owner, member, channel, base } = await setup();
  await createProject(owner, (await select<{ id: string }>(owner, "workspaces?select=id"))[0]!.id);
  await say(member, channel, "Смета готова");
  await openAs(page, owner, `${base}/chat`);
  const chats = page.getByRole("navigation", { name: "Чаты" });
  const row = chats.getByRole("link", { name: /^Общий/ });
  await expect(row).toContainText("Илья: Смета готова");
  // Новое сообщение меняет строку без перезагрузки, свой текст отмечен «Вы».
  await say(owner, channel, "Спасибо, посмотрю");
  await expect(row).toContainText("Вы: Спасибо, посмотрю", REALTIME);

  await page.getByRole("searchbox", { name: "Найти чат" }).fill("веб");
  await expect(chats.getByRole("link")).toHaveText([/^Веб-сайт/]);
  await page.getByRole("searchbox", { name: "Найти чат" }).fill("нет такого");
  await expect(chats.getByText("Такого чата нет")).toBeVisible();
  await page.getByRole("searchbox", { name: "Найти чат" }).fill("");
  await row.click();

  await expect(message(page, "Смета готова")).toBeVisible();
  if (isMobile) return;
  await message(page, "Смета готова").getByText("Смета готова").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Копировать текст" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Ответить в ветке" }).click();
  await expect(thread(page).getByRole("combobox")).toBeFocused();
});

test("ширина списка чатов: мышь, аватары, клавиатура и перезагрузка", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "На телефоне список занимает весь экран");
  const { owner, member, channel, chat } = await setup();
  await say(member, channel, "Смета готова");
  await openAs(page, owner, chat);
  const edge = page.getByRole("separator", { name: "Ширина списка чатов" });
  const preview = page.getByRole("navigation", { name: "Чаты" }).getByText("Илья: Смета готова");
  const width = async () => Number(await edge.getAttribute("aria-valuenow"));
  const drag = async (shift: number) => {
    const box = await edge.boundingBox();
    const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
    await page.mouse.move(x, 400);
    await page.mouse.down();
    await page.mouse.move(x + shift / 2, 400, { steps: 3 });
    await page.mouse.move(x + shift, 400, { steps: 3 });
    await page.mouse.up();
  };
  await expect.poll(width).toBe(320);
  await drag(80);
  await expect.poll(width).toBe(400);
  await page.reload();
  await expect.poll(width).toBe(400);

  // Узкий список показывает одни аватары, но чаты в нём по-прежнему открываются по имени.
  await drag(-330);
  await expect.poll(width).toBe(76);
  await expect(page.getByRole("searchbox", { name: "Найти чат" })).toBeHidden();
  expect((await preview.boundingBox())?.width).toBeLessThanOrEqual(1);
  await expect(page.getByRole("link", { name: /^Общий/ })).toBeVisible();

  await edge.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(width).toBe(240);
  await edge.dblclick();
  await expect.poll(width).toBe(320);
  await page.reload();
  await expect.poll(width).toBe(320);
});

test("комментарий к задаче сохраняется и удаляется", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const project = await createProject(owner, workspace.id);
  const created = await rpc(owner, "create_task", {
    p_project: project,
    p_title: "Обсудить",
    p_description: "",
    p_status: "todo",
    p_priority: "normal",
    p_assignee: null,
    p_due_date: null,
    p_command_key: randomUUID(),
  });
  const task = (created.body as { task_id: string }[])[0]?.task_id;
  await openAs(page, owner, `${base}/tasks/${task}`);
  const comments = page.getByRole("region", { name: "Комментарии" });
  await comments.getByLabel("Новый комментарий").fill("Готово к проверке");
  await comments.getByRole("button", { name: "Отправить комментарий" }).click();
  await expect(comments.getByRole("listitem")).toContainText("Готово к проверке");
  await comments.getByRole("button", { name: "Удалить" }).click();
  await expect(comments.getByText("Комментарий удалён")).toBeVisible();
});

test("360 px: канал, ветка и список без горизонтальной прокрутки", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Проверка только для телефона");
  await page.setViewportSize({ width: 360, height: 740 });
  const { owner, member, channel, base } = await setup();
  await say(member, channel, `Длинная ссылка https://example.com/${"a".repeat(300)}`);
  await say(member, channel, `\`\`\`\nconst line = "${"x".repeat(300)}";\n\`\`\``);
  await openAs(page, owner, `${base}/chat`);
  const fits = async () =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  await fits();
  await page.getByRole("navigation", { name: "Чаты" }).getByRole("link").first().click();
  await expect(message(page, "Длинная ссылка")).toBeVisible();
  await fits();
  const field = await composer(page).boundingBox();
  const nav = await page.getByRole("navigation", { name: "Основная навигация" }).boundingBox();
  expect((field?.y ?? 0) + (field?.height ?? 0)).toBeLessThanOrEqual(nav?.y ?? 0);
  await openMenu(page, "Длинная ссылка");
  await page.getByRole("menuitem", { name: "Ответить в ветке" }).click();
  await expect(thread(page).getByRole("combobox")).toBeFocused();
  await fits();
});
