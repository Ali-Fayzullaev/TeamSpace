import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createAccount, createInvite, createWorkspace, rpc, select, type Account } from "./api";
import { E2E_PASSWORD } from "./global-setup";

test.use({ storageState: { cookies: [], origins: [] } });

const code = (result: { body: unknown }) => (result.body as { message?: string }).message;

async function openAs(page: Page, account: Account, path: string) {
  await page.goto(`/login?next=${encodeURIComponent(path)}`);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Пароль").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === path);
}

async function addTask(account: Account, project: string, title: string) {
  const result = await rpc(account, "create_task", {
    p_project: project,
    p_title: title,
    p_description: "",
    p_status: "todo",
    p_priority: "normal",
    p_assignee: null,
    p_due_date: null,
    p_command_key: randomUUID(),
  });
  const row = (result.body as { task_id: string; task_number: number }[])[0];
  if (!row) throw new Error(`addTask: ${JSON.stringify(result.body)}`);
  return { id: row.task_id, number: row.task_number };
}

/** Владелец, пространство и проект WEB: каждый сценарий работает со своими данными. */
async function setup() {
  const owner = await createAccount("prj", "Мария Рогова");
  const workspace = await createWorkspace(owner, "Студия проектов");
  const created = await rpc(owner, "create_project", {
    p_workspace: workspace.id,
    p_key: "WEB",
    p_name: "Веб-сайт",
    p_color: "blue",
    p_description: "",
    p_lead: null,
    p_command_key: randomUUID(),
  });
  if (created.status >= 400) throw new Error(JSON.stringify(created.body));
  const project = created.body as string;
  return { owner, workspace, project, base: `/w/${workspace.slug}` };
}

const column = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("проект и задача создаются через интерфейс", async ({ page }) => {
  const owner = await createAccount("ui", "Юлия Интерфейс");
  const workspace = await createWorkspace(owner, "Новая студия");
  await openAs(page, owner, `/w/${workspace.slug}/projects`);
  await page.getByRole("button", { name: "Создать проект" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Название").fill("Приложение");
  await dialog.getByLabel("Ключ").fill("app");
  await dialog.getByRole("button", { name: "Создать проект" }).click();
  await expect(page).toHaveURL(/\/projects\/APP$/);
  await expect(page.getByRole("heading", { name: "Пока нет задач" })).toBeVisible();
  await page.getByRole("button", { name: "Добавить задачу" }).click();
  await page.getByRole("dialog").getByLabel("Название").fill("Собрать прототип");
  await page.getByRole("dialog").getByRole("button", { name: "Создать задачу" }).click();
  await expect(
    page.getByRole("link", { name: "Собрать прототип" }).filter({ visible: true }),
  ).toBeVisible();
});

test("A07: одновременные задачи получают разные номера", async ({ page }) => {
  const { owner, project, base } = await setup();
  const created = await Promise.all(
    ["Первая", "Вторая", "Третья", "Четвёртая"].map((title) => addTask(owner, project, title)),
  );
  expect(created.map((task) => task.number).sort()).toEqual([1, 2, 3, 4]);
  await openAs(page, owner, `${base}/projects/WEB?view=list`);
  await page.reload();
  await expect(page.getByRole("list", { name: "Список задач" }).getByRole("listitem")).toHaveCount(
    4,
  );
});

test("A08: свойства и фильтры совпадают на доске и в списке", async ({ page, isMobile }) => {
  const { owner, project, base } = await setup();
  const task = await addTask(owner, project, "Настроить оплату");
  await addTask(owner, project, "Посторонняя задача");
  await openAs(page, owner, `${base}/tasks/${task.id}`);

  await page.getByLabel("Исполнитель").selectOption({ label: "Мария Рогова" });
  await page.getByLabel("Приоритет").selectOption("high");
  await page.getByLabel("Новый пункт").fill("Проверить возврат");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Проверить возврат" })).toBeEnabled();
  await page.getByRole("checkbox", { name: "Проверить возврат" }).check();
  await page.getByRole("button", { name: "Новая метка" }).click();
  await page.getByLabel("Название метки").fill("Платежи");
  await page.getByRole("button", { name: "Создать метку" }).click();
  await expect(page.getByRole("checkbox", { name: "Платежи" })).toBeChecked();
  await expect(page.getByText("Изменения сохранены")).toBeVisible();

  await page.goto(`${base}/projects/WEB?view=board`);
  if (isMobile) await page.getByRole("button", { name: "Фильтры" }).click();
  await page.getByLabel("Приоритет").selectOption("high");
  await expect(page).toHaveURL(/priority=high/);
  await expect(page.getByRole("link", { name: "Посторонняя задача" })).toHaveCount(0);
  const card = page.getByRole("article").filter({ hasText: "Настроить оплату" });
  await expect(card).toContainText("Платежи");
  await expect(card).toContainText("1/1");
  await expect(card.getByRole("img", { name: "Исполнитель: Мария Рогова" })).toBeVisible();

  await page.getByRole("link", { name: "Список" }).click();
  await expect(page).toHaveURL(/priority=high.*view=list|view=list.*priority=high/);
  const shared = page.url();
  await page.goto("about:blank");
  await page.goto(shared);
  const rows = page.getByRole("list", { name: "Список задач" }).getByRole("listitem");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Настроить оплату");
  await expect(rows).toContainText("Платежи");
  await expect(rows).toContainText("Высокий");
});

test("A09: перенос мышью и клавиатурой, завершение и повторное открытие", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Перетаскивание проверяется на десктопе");
  const { owner, project, base } = await setup();
  const first = await addTask(owner, project, "Первая карточка");
  await addTask(owner, project, "Вторая карточка");
  await openAs(page, owner, `${base}/projects/WEB?view=board`);

  const titles = (name: string) => column(page, name).getByRole("article").getByRole("link");
  await column(page, "К работе")
    .getByRole("article")
    .filter({ hasText: "Первая карточка" })
    .dragTo(column(page, "В работе"));
  await expect(titles("В работе")).toHaveText(["Первая карточка"]);
  await expect(page.getByText("Сохраняем…")).toHaveCount(0);

  // Клавиатура: обратно в «К работе» (в конец), затем выше второй карточки.
  const card = page.getByRole("link", { name: "Первая карточка" });
  await card.focus();
  await card.press("Alt+ArrowLeft");
  await expect(titles("К работе")).toHaveText(["Вторая карточка", "Первая карточка"]);
  await expect(page.getByText("Сохраняем…")).toHaveCount(0);
  await expect(card).toBeFocused();
  await card.press("Alt+ArrowUp");
  await expect(titles("К работе")).toHaveText(["Первая карточка", "Вторая карточка"]);
  await expect(page.getByText("Сохраняем…")).toHaveCount(0);
  await page.reload();
  await expect(titles("К работе")).toHaveText(["Первая карточка", "Вторая карточка"]);

  await page.goto(`${base}/tasks/${first.id}`);
  await page.getByLabel("Статус").selectOption("done");
  await expect(page.getByText(/Завершил\(а\) Мария Рогова/)).toBeVisible();
  await page.getByLabel("Статус").selectOption("in_progress");
  await expect(page.getByText(/Завершил\(а\)/)).toHaveCount(0);
  const history = page.getByRole("region", { name: "История" });
  await expect(history.getByText("Задача открыта повторно")).toBeVisible();
  await expect(history.getByText("Задача завершена")).toBeVisible();
  const entries = history.getByRole("listitem");
  await expect(entries.filter({ hasText: "Мария Рогова" })).toHaveCount(await entries.count());
});

test("A10: вторая вкладка видит конфликт, карточка остаётся одна", async ({
  page,
  context,
  isMobile,
}) => {
  test.skip(isMobile, "Две вкладки проверяются на десктопе");
  const { owner, project, base } = await setup();
  const task = await addTask(owner, project, "Спорная карточка");
  await openAs(page, owner, `${base}/projects/WEB?view=board`);
  const second = await context.newPage();
  await second.goto(`${base}/projects/WEB?view=board`);
  const moveTo = async (tab: Page, status: string) => {
    await tab.getByRole("button", { name: `Переместить WEB-${task.number}` }).click();
    await tab.getByRole("menuitem", { name: status }).click();
  };
  await expect(column(second, "К работе").getByRole("article")).toHaveCount(1);

  await moveTo(page, "В работе");
  await expect(column(page, "В работе").getByRole("article")).toHaveCount(1);
  await expect(page.getByText("Сохраняем…")).toHaveCount(0);
  await moveTo(second, "На проверке");
  await expect(second.getByText("Карточку уже изменили в другой вкладке")).toBeVisible();
  await expect(column(second, "В работе").getByRole("article")).toHaveCount(1);
  await expect(second.getByRole("article")).toHaveCount(1);
});

test("A11: архивный проект доступен только для чтения", async ({ page }) => {
  const { owner, project, base } = await setup();
  const task = await addTask(owner, project, "Архивная задача");
  await openAs(page, owner, `${base}/projects/WEB`);
  await page.getByRole("button", { name: "В архив" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "В архив" }).click();
  await expect(page.getByText("В архиве, только чтение")).toBeVisible();

  await page.goto(`${base}/projects`);
  await expect(page.getByRole("link", { name: /Веб-сайт/ })).toHaveCount(0);

  await page.goto(`${base}/tasks/${task.id}`);
  await expect(page.getByLabel("Статус")).toBeDisabled();
  await expect(page.getByRole("region", { name: "История" })).toContainText("Задача создана");
  const denied = await rpc(owner, "update_task", {
    p_task: task.id,
    p_expected_revision: 1,
    p_patch: { title: "Взлом архива" },
  });
  expect(code(denied)).toBe("FORBIDDEN");
});

test("A04, A05: посторонний не видит задачу, наблюдатель не изменяет", async ({ page }) => {
  const { owner, workspace, project, base } = await setup();
  const task = await addTask(owner, project, "Секретный запуск");
  const [viewer, outsider] = await Promise.all([
    createAccount("viewer", "Нил Наблюдатель"),
    createAccount("outsider", "Чужой Человек"),
  ]);
  const invite = await createInvite(owner, workspace.id, "viewer");
  await rpc(viewer, "accept_invite", { p_token: invite.token });
  const move = {
    p_task: task.id,
    p_status: "done",
    p_before: null,
    p_expected_revision: 1,
  };
  expect(code(await rpc(viewer, "move_task", move))).toBe("FORBIDDEN");
  expect(await select(viewer, `tasks?select=id&id=eq.${task.id}`)).toHaveLength(1);
  expect(code(await rpc(outsider, "move_task", move))).toBe("NOT_FOUND");
  expect(await select(outsider, `tasks?select=id&id=eq.${task.id}`)).toHaveLength(0);

  await openAs(page, outsider, `${base}/tasks/${task.id}`);
  await expect(page.getByRole("heading", { name: "Материал недоступен" })).toBeVisible();
  await expect(page.getByText("Секретный запуск")).toHaveCount(0);
});

test("A28: на 360 px назначение и статус меняются без перетаскивания", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Проверка только для телефона");
  await page.setViewportSize({ width: 360, height: 740 });
  const { owner, project, base } = await setup();
  await addTask(owner, project, "Проверить на телефоне");
  await openAs(page, owner, `${base}/projects/WEB`);
  const noOverflow = async () =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  await noOverflow();
  await page
    .getByRole("list", { name: "Список задач" })
    .getByRole("link", { name: "Проверить на телефоне" })
    .click();
  // Next держит прошлую страницу скрытой в DOM, поэтому поля ищем внутри карточки.
  const properties = page.getByRole("complementary", { name: "Свойства задачи" });
  await properties.getByLabel("Исполнитель").selectOption({ label: "Мария Рогова" });
  await properties.getByLabel("Статус").selectOption("review");
  await expect(page.getByRole("region", { name: "История" })).toContainText(
    "Статус: К работе → На проверке",
  );
  await noOverflow();
  await page.reload();
  await expect(page.getByLabel("Статус")).toHaveValue("review");
  await expect(page.getByLabel("Исполнитель")).toHaveValue(owner.id);
});

test("«Сегодня» показывает мои задачи со сроком и просроченные", async ({ page }) => {
  const { owner, project, base } = await setup();
  const task = await addTask(owner, project, "Просроченный отчёт");
  await rpc(owner, "update_task", {
    p_task: task.id,
    p_expected_revision: 1,
    p_patch: { assignee_id: owner.id, due_date: "2026-01-15" },
  });
  await addTask(owner, project, "Чужая без срока");
  await openAs(page, owner, `${base}/today`);
  await expect(page.getByRole("link", { name: /Просроченный отчёт/ })).toBeVisible();
  await expect(page.getByText("Чужая без срока")).toHaveCount(0);
});
