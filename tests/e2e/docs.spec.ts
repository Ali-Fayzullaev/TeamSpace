import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createAccount, createWorkspace, join, openAs, rpc, select, type Account } from "./api";

test.use({ storageState: { cookies: [], origins: [] } });

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const fail = (result: { body: unknown }) => {
  const { message, details } = result.body as { message?: string; details?: string | null };
  return [message, details ?? null];
};

async function setup() {
  const owner = await createAccount("docs", "Мария Рогова");
  const workspace = await createWorkspace(owner, "Студия документов");
  return { owner, workspace, base: `/w/${workspace.slug}` };
}

async function create(
  account: Account,
  workspaceId: string,
  title: string,
  options: { text?: string; parent?: string; project?: string } = {},
) {
  const result = await rpc(account, "create_document", {
    p_workspace: workspaceId,
    p_project: options.project ?? null,
    p_parent: options.parent ?? null,
    p_title: title,
    p_content: options.text ? paragraph(options.text) : null,
    p_command_key: randomUUID(),
  });
  if (result.status >= 400) throw new Error(JSON.stringify(result.body));
  return result.body as string;
}

async function createTask(owner: Account, workspaceId: string, title: string) {
  const project = await rpc(owner, "create_project", {
    p_workspace: workspaceId,
    p_key: "WEB",
    p_name: "Веб-сайт",
    p_color: "blue",
    p_description: "",
    p_lead: null,
    p_command_key: randomUUID(),
  });
  const task = await rpc(owner, "create_task", {
    p_project: project.body,
    p_title: title,
    p_description: "",
    p_status: "todo",
    p_priority: "normal",
    p_assignee: null,
    p_due_date: null,
    p_command_key: randomUUID(),
  });
  if (task.status >= 400) throw new Error(JSON.stringify(task.body));
  return {
    project: project.body as string,
    task: ((task.body as { task_id?: string }[])[0]?.task_id ?? task.body) as string,
  };
}

type Row = { title: string; plain_text: string; revision: number };
const stored = async (account: Account, id: string) => {
  const [row] = await select<Row>(
    account,
    `documents?select=title,plain_text,revision&id=eq.${id}`,
  );
  if (!row) throw new Error("Документ не найден");
  return row;
};
const versions = (account: Account, id: string) =>
  select<{ revision: number; author_id: string; created_at: string }>(
    account,
    `document_versions?select=revision,author_id,created_at&document_id=eq.${id}&order=revision`,
  );

const text = (page: Page) => page.getByRole("textbox", { name: "Текст документа" });
const title = (page: Page) => page.getByRole("textbox", { name: "Название документа" });
const saved = (page: Page) => expect(page.locator("main [data-status='saved']")).toBeVisible();
const typeAtEnd = async (page: Page, value: string) => {
  await text(page).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(value);
};

test("A17: форматирование и текст сохраняются сами, версии не дублируются", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  await openAs(page, owner, `${base}/docs`);
  await page.getByRole("button", { name: "Создать документ" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Название").fill("План запуска");
  await dialog.getByRole("button", { name: "Создать документ" }).click();
  await expect(title(page)).toHaveValue("План запуска");
  const id = page.url().split("/").at(-1) ?? "";

  await text(page).click();
  await page.keyboard.type("/заголовок 2");
  await expect(page.getByRole("option", { name: "Заголовок 2" })).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Проверки");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/чек");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Узкий экран");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Важный ");
  await page.keyboard.press("Control+b");
  await page.keyboard.type("срок");
  await page.keyboard.press("Control+b");
  await expect(
    page.locator("main [data-status='dirty'], main [data-status='saving']"),
  ).toBeVisible();
  await saved(page);
  await text(page).getByRole("checkbox").check();
  await saved(page);

  await expect.poll(async () => (await stored(owner, id)).plain_text).toContain("Важный срок");
  await page.reload();
  await expect(text(page).getByRole("heading", { level: 2, name: "Проверки" })).toBeVisible();
  await expect(text(page).locator("strong")).toHaveText("срок");
  await expect(text(page).getByRole("checkbox")).toBeChecked();

  // Явное сохранение без изменений не плодит одинаковые версии.
  await text(page).click();
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await versions(owner, id)).length).toBe(2);
  await saved(page);
  // Ожидание начинается до нажатия: на быстрой машине ответ приходит раньше следующей строки.
  const response = page.waitForResponse((item) => item.url().includes("rpc/save_document"));
  await page.keyboard.press("Control+s");
  await response;
  expect(await versions(owner, id)).toHaveLength(2);
  expect(await select(owner, `documents?select=id&workspace_id=eq.${workspace.id}`)).toHaveLength(
    1,
  );
});

test("A17: переход по ссылке ждёт сохранения, при обрыве текст не теряется", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const id = await create(owner, workspace.id, "Заметки", { text: "Начало" });
  await openAs(page, owner, `${base}/docs/${id}`);
  await typeAtEnd(page, " и быстрый уход");
  await page
    .getByRole("navigation", { name: "Путь к документу" })
    .getByRole("link", { name: "Документы" })
    .click();
  await expect(page).toHaveURL(`${base}/docs`);
  expect((await stored(owner, id)).plain_text).toContain("и быстрый уход");

  await page.goto(`${base}/docs/${id}`);
  await page.route("**/rest/v1/rpc/save_document", (route) => route.abort("connectionreset"));
  await typeAtEnd(page, " без сети");
  await page
    .getByRole("navigation", { name: "Путь к документу" })
    .getByRole("link", { name: "Документы" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Правки не сохранены" });
  await expect(dialog).toBeVisible();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Скачать копию" }).click();
  expect((await download).suggestedFilename()).toBe("Заметки.txt");
  await dialog.getByRole("button", { name: "Уйти" }).click();
  await expect(page).toHaveURL(`${base}/docs`);

  await page.unroute("**/rest/v1/rpc/save_document");
  await page.goto(`${base}/docs/${id}`);
  await expect(text(page)).toContainText("и быстрый уход без сети");
  await expect.poll(async () => (await stored(owner, id)).plain_text).toContain("без сети");
  await saved(page);
});

test("A18: вторая вкладка видит конфликт и сохраняет копию", async ({ page, context }) => {
  const { owner, workspace, base } = await setup();
  const id = await create(owner, workspace.id, "Условия", { text: "Основа" });
  await openAs(page, owner, `${base}/docs/${id}`);
  const second = await context.newPage();
  // Проверка по фокусу отключена: конфликт должен найти сам сервер при сохранении.
  await second.route("**/rest/v1/documents?select=revision*", (route) => route.abort());
  await second.goto(`${base}/docs/${id}`);
  await expect(text(second)).toContainText("Основа");

  await typeAtEnd(page, " от первой вкладки");
  await expect.poll(async () => (await stored(owner, id)).plain_text).toContain("первой");
  await typeAtEnd(second, " от второй вкладки");
  const dialog = second.getByRole("dialog", { name: "Документ изменили в другом месте" });
  await expect(dialog.getByRole("region", { name: "Ваша версия" })).toContainText("от второй");
  const server = dialog.getByRole("region", { name: "Версия на сервере" });
  await expect(server).toContainText("от первой");
  await expect(server).toContainText("Мария Рогова");
  expect((await stored(owner, id)).plain_text).not.toContain("второй");

  await dialog.getByRole("button", { name: "Сохранить мою копию" }).click();
  await expect(title(second)).toHaveValue("Условия (моя копия)");
  await expect(text(second)).toContainText("Основа от второй вкладки");
  expect((await stored(owner, id)).plain_text).toContain("Основа от первой вкладки");
  expect(await select(owner, `documents?select=id&workspace_id=eq.${workspace.id}`)).toHaveLength(
    2,
  );
});

test("A18: свежая версия открывается только после подтверждения", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const id = await create(owner, workspace.id, "Условия", { text: "Основа" });
  // Без Realtime вкладка не узнаёт о чужой правке сразу, как при обрыве связи.
  await page.routeWebSocket(/realtime/, () => {});
  await openAs(page, owner, `${base}/docs/${id}`);
  await expect(text(page)).toContainText("Основа");
  await rpc(owner, "save_document", {
    p_document: id,
    p_expected_revision: 1,
    p_title: "Условия",
    p_content: paragraph("Правка коллеги"),
    p_explicit: false,
  });
  await typeAtEnd(page, " и моя правка");
  const dialog = page.getByRole("dialog", { name: "Документ изменили в другом месте" });
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(text(page)).toContainText("Основа и моя правка");
  await page.getByRole("button", { name: "Сравнить версии" }).click();
  await dialog.getByRole("button", { name: "Открыть свежую версию" }).click();
  await dialog.getByRole("button", { name: "Да, открыть свежую" }).click();
  await expect(text(page)).toHaveText("Правка коллеги");
  await saved(page);
  await typeAtEnd(page, " дополнена");
  await expect
    .poll(async () => (await stored(owner, id)).plain_text)
    .toContain("коллеги дополнена");
});

test("A18: без правок свежая версия появляется сама", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const id = await create(owner, workspace.id, "Условия", { text: "Основа" });
  await openAs(page, owner, `${base}/docs/${id}`);
  await expect(text(page)).toContainText("Основа");
  await rpc(owner, "save_document", {
    p_document: id,
    p_expected_revision: 1,
    p_title: "Условия поставки",
    p_content: paragraph("Правка коллеги"),
    p_explicit: false,
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(text(page)).toHaveText("Правка коллеги");
  await expect(title(page)).toHaveValue("Условия поставки");
});

test("A19: восстановление версии и возврат создают новые редакции", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const id = await create(owner, workspace.id, "Решение", { text: "Первый вариант" });
  await rpc(owner, "save_document", {
    p_document: id,
    p_expected_revision: 1,
    p_title: "Решение",
    p_content: paragraph("Второй вариант"),
    p_explicit: true,
  });
  await openAs(page, owner, `${base}/docs/${id}`);
  await expect(text(page)).toHaveText("Второй вариант");
  const dialog = page.getByRole("dialog", { name: "История версий" });
  const restore = async (revision: number, expected: string) => {
    await page.getByRole("button", { name: "История" }).click();
    await dialog.getByRole("button", { name: `Редакция ${revision} ·` }).click();
    await expect(dialog.getByRole("region", { name: "Просмотр версии" })).toContainText(expected);
    await dialog.getByRole("button", { name: "Восстановить эту версию" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(text(page)).toHaveText(expected);
  };
  await restore(1, "Первый вариант");
  await restore(2, "Второй вариант");
  const rows = await versions(owner, id);
  expect(rows.map((row) => row.revision)).toEqual([1, 2, 3, 4]);
  expect(rows.every((row) => row.author_id === owner.id && row.created_at)).toBe(true);
  // Редактор продолжает работу с новой редакции.
  await typeAtEnd(page, " принят");
  await expect
    .poll(async () => (await stored(owner, id)).plain_text)
    .toContain("Второй вариант принят");
});

test("A20: одна связь документа и задачи, переход в обе стороны", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const { task } = await createTask(owner, workspace.id, "Проверить оформление заказа");
  const id = await create(owner, workspace.id, "Условия приёмки", { text: "Список проверок" });
  await openAs(page, owner, `${base}/tasks/${task}`);
  const documents = page.getByRole("region", { name: "Документы" });
  await documents.getByRole("button", { name: "Связать" }).click();
  const picker = page.getByRole("dialog", { name: "Связать с документом" });
  await picker.getByRole("searchbox").fill("приёмки");
  await picker.getByRole("button", { name: "Условия приёмки" }).click();
  await expect(documents.getByRole("link", { name: "Условия приёмки" })).toBeVisible();

  const again = await rpc(owner, "link_task_document", { p_task: task, p_document: id });
  expect(again.status).toBeLessThan(300);
  expect(await select(owner, `task_documents?select=task_id&task_id=eq.${task}`)).toHaveLength(1);

  await documents.getByRole("link", { name: "Условия приёмки" }).click();
  await expect(page).toHaveURL(`${base}/docs/${id}`);
  const tasks = page.getByRole("region", { name: "Связанные задачи" });
  await tasks.getByRole("link", { name: /Проверить оформление заказа/ }).click();
  await expect(page).toHaveURL(`${base}/tasks/${task}`);

  await documents.getByRole("button", { name: "Убрать связь: Условия приёмки" }).click();
  await expect(documents.getByText("Связанных документов пока нет.")).toBeVisible();
  expect((await stored(owner, id)).plain_text).toContain("Список проверок");
});

test("A20: чужая задача и чужой документ не связываются", async () => {
  const [mine, other] = await Promise.all([setup(), setup()]);
  const { task } = await createTask(mine.owner, mine.workspace.id, "Моя задача");
  const foreign = await create(other.owner, other.workspace.id, "Чужой документ");
  const result = await rpc(mine.owner, "link_task_document", {
    p_task: task,
    p_document: foreign,
  });
  expect(fail(result)[0]).toBe("NOT_FOUND");
  expect(await select(mine.owner, `documents?select=id&id=eq.${foreign}`)).toHaveLength(0);
  expect(
    await select(mine.owner, `document_versions?select=id&document_id=eq.${foreign}`),
  ).toHaveLength(0);
});

test("A27: опасная разметка и ссылки в документ не попадают", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const id = await create(owner, workspace.id, "Вставка", { text: "Основа" });
  const dangerous = await rpc(owner, "save_document", {
    p_document: id,
    p_expected_revision: 1,
    p_title: "Вставка",
    p_content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "нажми",
              marks: [{ type: "link", attrs: { href: "javascript:window.hacked=1" } }],
            },
          ],
        },
      ],
    },
    p_explicit: false,
  });
  expect(fail(dangerous)).toEqual(["INVALID_INPUT", "document_link"]);

  await openAs(page, owner, `${base}/docs/${id}`);
  const external: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("evil.example")) external.push(request.url());
  });
  await text(page).click();
  await page.keyboard.press("Control+End");
  await text(page).evaluate((element) => {
    const data = new DataTransfer();
    data.setData(
      "text/html",
      `<p onclick="window.hacked=1">абзац <img src="https://evil.example/x.png" onerror="window.hacked=1">
       <a href="javascript:window.hacked=1">плохая</a> <a href="https://example.com/ok">хорошая</a></p>
       <script>window.hacked=1</script><iframe src="https://evil.example"></iframe>`,
    );
    // Firefox не отдаёт данные искусственного ClipboardEvent, поэтому задаём их явно.
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: data });
    element.dispatchEvent(paste);
  });
  await expect(text(page)).toContainText("хорошая");
  await expect.poll(async () => (await stored(owner, id)).plain_text).toContain("хорошая");
  await page.reload();
  await expect(text(page).getByRole("link", { name: "хорошая" })).toHaveAttribute(
    "href",
    "https://example.com/ok",
  );
  await expect(text(page).locator("a")).toHaveCount(1);
  await expect(text(page).locator("img, iframe, script, [onclick]")).toHaveCount(0);
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
  expect(external).toEqual([]);
});

test("Дерево: вложенность, перенос без цикла, архив ветки", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const root = await create(owner, workspace.id, "База знаний");
  const child = await create(owner, workspace.id, "Процессы", { parent: root });
  const leaf = await create(owner, workspace.id, "Релизы", { parent: child });
  const deep = await rpc(owner, "create_document", {
    p_workspace: workspace.id,
    p_project: null,
    p_parent: leaf,
    p_title: "Четвёртый уровень",
    p_content: null,
    p_command_key: randomUUID(),
  });
  expect(fail(deep)).toEqual(["INVALID_INPUT", "document_depth"]);
  const cycle = await rpc(owner, "move_document", {
    p_document: root,
    p_parent: leaf,
    p_project: null,
  });
  expect(fail(cycle)).toEqual(["INVALID_INPUT", "document_cycle"]);

  await openAs(page, owner, `${base}/docs/${leaf}`);
  await expect(page.getByRole("region", { name: "Вложенные страницы" })).toHaveCount(0);
  await page.getByRole("button", { name: "Действия с документом" }).click();
  await page.getByRole("menuitem", { name: "Перенести" }).click();
  const move = page.getByRole("dialog", { name: "Перенести документ" });
  await move.getByLabel("Родительская страница").selectOption({ label: "База знаний" });
  await move.getByRole("button", { name: "Перенести" }).click();
  await expect(move).toHaveCount(0);
  const path = page.getByRole("navigation", { name: "Путь к документу" });
  await expect(path.getByRole("link")).toHaveText(["Документы", "База знаний"]);

  await path.getByRole("link", { name: "База знаний" }).click();
  await expect(title(page)).toHaveValue("База знаний");
  await page.getByRole("button", { name: "Действия с документом" }).click();
  await page.getByRole("menuitem", { name: "В архив" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "В архив" }).click();
  await expect(page.getByText("В архиве, только чтение")).toBeVisible();
  await expect(title(page)).toHaveCount(0);
  await page.goto(`${base}/docs`);
  await expect(page.getByRole("heading", { name: "Пока нет документов" })).toBeVisible();
  await page.getByRole("link", { name: "Архив" }).click();
  await expect(page.getByRole("region", { name: "Страницы" }).getByRole("link")).toHaveCount(3);
});

test("Наблюдатель читает, посторонний не видит", async ({ page, browser }) => {
  const { owner, workspace, base } = await setup();
  const [viewer, stranger] = await Promise.all([
    createAccount("docs", "Вера Сомова"),
    createAccount("docs", "Пётр Чужой"),
  ]);
  await join(owner, workspace.id, viewer, "viewer");
  const id = await create(owner, workspace.id, "Регламент", { text: "Текст регламента" });
  await openAs(page, viewer, `${base}/docs/${id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Регламент" })).toBeVisible();
  await expect(page.getByText("Текст регламента")).toBeVisible();
  await expect(page.getByText("Только чтение")).toBeVisible();
  await expect(title(page)).toHaveCount(0);
  await expect(page.getByRole("toolbar")).toHaveCount(0);
  const forbidden = await rpc(viewer, "save_document", {
    p_document: id,
    p_expected_revision: 1,
    p_title: "Взлом",
    p_content: paragraph("нет"),
    p_explicit: false,
  });
  expect(fail(forbidden)[0]).toBe("FORBIDDEN");

  const context = await browser.newContext();
  const outside = await context.newPage();
  await openAs(outside, stranger, `${base}/docs/${id}`);
  await expect(outside.getByRole("heading", { name: "Материал недоступен" })).toBeVisible();
  await expect(outside.getByText("Регламент")).toHaveCount(0);
  await context.close();
});

test("Файл задачи прикладывается и удаляется", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const { task } = await createTask(owner, workspace.id, "Приложить макет");
  await openAs(page, owner, `${base}/tasks/${task}`);
  const files = page.getByRole("region", { name: "Вложения" });
  await files.getByLabel("Выбрать файлы для задачи").setInputFiles({
    name: "макет.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"),
  });
  await expect(files.getByRole("button", { name: "Скачать макет.pdf" })).toBeVisible();
  await files.getByRole("button", { name: "Удалить файл макет.pdf" }).click();
  await expect(files.getByText("PNG, JPEG, WebP или PDF до 10 МБ.")).toBeVisible();
});

test("Страница документа помещается в 360 px", async ({ page }) => {
  const { owner, workspace, base } = await setup();
  const id = await create(owner, workspace.id, "Очень длинное название документа о проверках", {
    text: `Ссылка ${"а".repeat(200)}`,
  });
  await page.setViewportSize({ width: 360, height: 740 });
  await openAs(page, owner, `${base}/docs/${id}`);
  await expect(text(page)).toBeVisible();
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto(`${base}/docs`);
  await expect(page.getByRole("region", { name: "Страницы" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});
