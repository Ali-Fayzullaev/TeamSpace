import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  apiUrl,
  callFunction,
  createAccount,
  createWorkspace,
  join,
  openAs,
  png,
  rpc,
  select,
  watchTable,
  type Account,
} from "./api";

test.use({ storageState: { cookies: [], origins: [] } });

const REALTIME = { timeout: 15_000 };

function ok<T>(result: { status: number; body: unknown }): T {
  if (result.status >= 400) throw new Error(JSON.stringify(result.body));
  return result.body as T;
}

async function setup() {
  const [owner, member] = await Promise.all([
    createAccount("net", "Мария Рогова"),
    createAccount("net", "Денис Соколов"),
  ]);
  const workspace = await createWorkspace(owner, "Студия связи");
  await join(owner, workspace.id, member);
  const project = ok<string>(
    await rpc(owner, "create_project", {
      p_workspace: workspace.id,
      p_key: "WEB",
      p_name: "Веб-сайт",
      p_color: "blue",
      p_description: "",
      p_lead: null,
      p_command_key: randomUUID(),
    }),
  );
  const [channel] = await select<{ id: string }>(
    owner,
    `channels?select=id&workspace_id=eq.${workspace.id}&project_id=is.null`,
  );
  return { owner, member, workspace, project, channel: channel!.id, base: `/w/${workspace.slug}` };
}

async function addTask(account: Account, project: string, title: string, assignee?: string) {
  const [task] = ok<{ task_id: string }[]>(
    await rpc(account, "create_task", {
      p_project: project,
      p_title: title,
      p_description: "Первое описание",
      p_status: "todo",
      p_priority: "normal",
      p_assignee: assignee ?? null,
      p_due_date: null,
      p_command_key: randomUUID(),
    }),
  );
  return task!.task_id;
}

const move = async (account: Account, task: string, status: string, revision: number) =>
  ok(
    await rpc(account, "move_task", {
      p_task: task,
      p_status: status,
      p_before: null,
      p_expected_revision: revision,
    }),
  );
const say = async (account: Account, channel: string, body: string) =>
  ok<string>(
    await rpc(account, "send_message", {
      p_channel: channel,
      p_parent: null,
      p_body: body,
      p_client_id: randomUUID(),
      p_uploads: [],
    }),
  );

const column = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const offline = (page: Page) => page.getByRole("status").filter({ hasText: "Нет связи" });

/** Подписка готова: дальше изменения приходят без перезагрузки. */
async function live(page: Page) {
  await expect(page.locator("[data-connection=online]")).toBeAttached(REALTIME);
}

test("доска и карточка обновляются в другой вкладке без перезагрузки", async ({ page }) => {
  const { owner, member, project, base } = await setup();
  const task = await addTask(owner, project, "Общая карточка");
  await openAs(page, owner, `${base}/projects/WEB?view=list`);
  await live(page);
  const row = page.getByRole("main").getByRole("link", { name: /Общая карточка/ });
  await expect(row).toBeVisible();
  await addTask(member, project, "Новая от коллеги");
  await expect(page.getByRole("main").getByRole("link", { name: /Новая от коллеги/ })).toBeVisible(
    REALTIME,
  );

  await page.goto(`${base}/tasks/${task}`);
  await live(page);
  await page.getByLabel("Описание").fill("Моя незаконченная мысль");
  await move(member, task, "review", 1);
  ok(await rpc(member, "add_checklist_item", { p_task: task, p_title: "Проверить форму" }));
  ok(
    await rpc(member, "add_task_comment", {
      p_task: task,
      p_body: "Посмотрите ещё раз",
      p_client_id: randomUUID(),
    }),
  );
  await expect(page.getByLabel("Статус")).toHaveValue("review", REALTIME);
  await expect(page.getByText("Проверить форму")).toBeVisible(REALTIME);
  await expect(page.getByText("Посмотрите ещё раз")).toBeVisible(REALTIME);
  await expect(page.getByLabel("Описание")).toHaveValue("Моя незаконченная мысль");
});

test("A25: без сети текст задачи остаётся, после подключения приходят чужие изменения", async ({
  page,
  context,
}) => {
  const { owner, member, project, base } = await setup();
  const task = await addTask(owner, project, "Карточка без сети");
  await openAs(page, owner, `${base}/tasks/${task}`);
  await live(page);

  await context.setOffline(true);
  await expect(offline(page)).toContainText("Нет связи");
  await expect(page.getByLabel("Статус")).toBeDisabled();
  await page.getByLabel("Описание").fill("Текст, набранный без сети");
  await page.getByLabel("Новый комментарий").fill("Комментарий без сети");
  await move(member, task, "in_progress", 1);
  // Переход ждёт связи и не уводит на страницу ошибки браузера.
  await page.getByRole("link", { name: "Веб-сайт" }).filter({ visible: true }).last().click();
  await expect(page.getByLabel("Описание")).toHaveValue("Текст, набранный без сети");

  await context.setOffline(false);
  await expect(page).toHaveURL(/\/projects\/WEB$/, REALTIME);
  await expect(offline(page)).toHaveCount(0, REALTIME);
  await page.goto(`${base}/tasks/${task}`);
  await expect(page.getByLabel("Статус")).toHaveValue("in_progress");
  await expect(page.getByLabel("Описание")).toHaveValue("Текст, набранный без сети");
  await expect(page.getByLabel("Новый комментарий")).toHaveValue("Комментарий без сети");
  await page.getByRole("button", { name: "Сохранить текст" }).click();
  await expect(page.getByText("Есть несохранённый текст")).toHaveCount(0);
  await expect
    .poll(async () => select(owner, `tasks?select=description&id=eq.${task}`))
    .toEqual([{ description: "Текст, набранный без сети" }]);
});

test("A25: доска без сети не двигает карточки и догоняет изменения", async ({
  page,
  context,
  isMobile,
}) => {
  test.skip(isMobile, "Доска проверяется на широком экране");
  const { owner, member, project, base } = await setup();
  const task = await addTask(owner, project, "Карточка на доске");
  await openAs(page, owner, `${base}/projects/WEB?view=board`);
  await live(page);
  await context.setOffline(true);
  await expect(page.getByText("Нет связи: карточки временно нельзя перемещать")).toBeVisible();
  await expect(page.getByRole("button", { name: "Переместить WEB-1" })).toHaveCount(0);
  await page.getByRole("link", { name: "Карточка на доске" }).press("Alt+ArrowRight");
  await expect(column(page, "К работе").getByRole("article")).toHaveCount(1);
  await move(member, task, "review", 1);
  await context.setOffline(false);
  await expect(column(page, "На проверке").getByRole("article")).toHaveCount(1, REALTIME);
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Переместить WEB-1" })).toBeVisible(REALTIME);
});

test("A25: сообщение без сети отправляется один раз после подключения", async ({
  page,
  context,
}) => {
  const { owner, member, channel, base } = await setup();
  await openAs(page, owner, `${base}/chat/${channel}`);
  await live(page);
  await context.setOffline(true);
  await expect(offline(page)).toContainText("Нет связи");
  const composer = page.getByLabel("Сообщение в «Общий»");
  await composer.fill("Написано без сети");
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect(page.getByRole("button", { name: "Повторить" })).toBeVisible();
  await composer.fill("Черновик");
  // Выход без сети не удаётся и черновик не стирает.
  await page.getByRole("button", { name: "Меню профиля" }).click();
  await page.getByRole("menuitem", { name: "Выйти из аккаунта" }).click();
  await expect(page.getByText("Не удалось выйти")).toBeVisible();
  await say(member, channel, "Сообщение коллеги");

  await context.setOffline(false);
  const feed = page.getByRole("log", { name: /^Сообщения канала/ });
  await expect(feed.getByText("Сообщение коллеги")).toBeVisible(REALTIME);
  await expect(page.getByRole("button", { name: "Повторить" })).toHaveCount(0, REALTIME);
  await expect(feed.getByText("Написано без сети")).toHaveCount(1);
  await expect(composer).toHaveValue("Черновик");
  const saved = await select<{ body: string }>(
    owner,
    `messages?select=body&channel_id=eq.${channel}&order=created_at`,
  );
  expect(saved.map((row) => row.body).sort()).toEqual(["Написано без сети", "Сообщение коллеги"]);
});

test("A26: исключённый участник теряет доску, подписку, назначения и файлы", async ({
  page,
  browser,
  isMobile,
}) => {
  test.skip(isMobile, "Права не зависят от ширины экрана");
  test.setTimeout(150_000);
  const { owner, member, workspace, project, channel, base } = await setup();
  const task = await addTask(owner, project, "Задача Дениса", member.id);
  const done = await addTask(owner, project, "Готовая задача", member.id);
  await move(owner, done, "done", 1);

  const ownerPage = await (await browser.newContext()).newPage();
  await openAs(ownerPage, owner, `${base}/chat/${channel}`);
  await ownerPage
    .getByLabel("Выбрать файлы")
    .setInputFiles({ name: "смета.png", mimeType: "image/png", buffer: png() });
  await expect(ownerPage.getByRole("button", { name: "Убрать смета.png" })).toBeVisible();
  await ownerPage.getByRole("button", { name: "Отправить" }).click();
  await expect(ownerPage.getByRole("img", { name: "смета.png" })).toBeVisible();
  await ownerPage.context().close();

  await openAs(page, member, `${base}/projects/WEB?view=board`);
  await live(page);
  const [messages, tasks] = await Promise.all([
    watchTable(member, workspace.id, "messages"),
    watchTable(member, workspace.id, "tasks"),
  ]);
  await say(owner, channel, "До исключения");
  await expect.poll(() => messages.events.length, REALTIME).toBe(1);
  const [file] = await select<{ id: string }>(member, "attachments?select=id");
  const signed = ok<{ path: string }>(await callFunction(member, "sign", { id: file!.id }));
  const url = apiUrl(signed.path);
  const signedAt = Date.now();
  expect((await fetch(url)).status).toBe(200);

  ok(await rpc(owner, "remove_member", { p_workspace: workspace.id, p_user: member.id }));
  await expect(page).toHaveURL(/\/workspaces/, REALTIME);
  await expect(page.getByText("Доступ к пространству закрыт")).toBeVisible();
  await expect(page.getByText("Задача Дениса")).toHaveCount(0);

  const seen = { messages: messages.events.length, tasks: tasks.events.length };
  await say(owner, channel, "После исключения");
  await addTask(owner, project, "Секретная задача");
  await new Promise((wait) => setTimeout(wait, 3000));
  expect(messages.events).toHaveLength(seen.messages);
  expect(JSON.stringify(tasks.events)).not.toContain("Секретная задача");
  await Promise.all([messages.close(), tasks.close()]);

  expect(await select(member, `tasks?select=id&workspace_id=eq.${workspace.id}`)).toEqual([]);
  expect(await select(member, `messages?select=id&workspace_id=eq.${workspace.id}`)).toEqual([]);
  expect((await callFunction(member, "sign", { id: file!.id })).status).toBe(404);
  expect(await select(owner, `tasks?select=assignee_id&id=eq.${task}`)).toEqual([
    { assignee_id: null },
  ]);
  // Ранее выданная ссылка живёт не дольше 60 секунд.
  await new Promise((wait) => setTimeout(wait, Math.max(0, signedAt + 61_000 - Date.now())));
  expect((await fetch(url)).status).toBeGreaterThanOrEqual(400);
});
