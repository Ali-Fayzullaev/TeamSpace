import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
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

const ok = (result: { status: number; body: unknown }) => {
  if (result.status >= 400) throw new Error(JSON.stringify(result.body));
  return result.body;
};

async function setup() {
  const [owner, member] = await Promise.all([
    createAccount("personal", "Мария Рогова"),
    createAccount("personal", "Денис Соколов"),
  ]);
  const workspace = await createWorkspace(owner, "Студия входящих");
  await join(owner, workspace.id, member);
  const project = ok(
    await rpc(owner, "create_project", {
      p_workspace: workspace.id,
      p_key: "WEB",
      p_name: "Запуск сайта",
      p_color: "blue",
      p_description: "",
      p_lead: null,
      p_command_key: randomUUID(),
    }),
  ) as string;
  const [channel] = await select<{ id: string }>(
    owner,
    `channels?select=id&workspace_id=eq.${workspace.id}&kind=eq.general`,
  );
  return {
    owner,
    member,
    workspace,
    project,
    channel: channel?.id ?? "",
    base: `/w/${workspace.slug}`,
  };
}

async function task(
  account: Account,
  project: string,
  title: string,
  options: { assignee?: string; due?: string; status?: string; description?: string } = {},
) {
  const rows = ok(
    await rpc(account, "create_task", {
      p_project: project,
      p_title: title,
      p_description: options.description ?? "",
      p_status: options.status ?? "todo",
      p_priority: "normal",
      p_assignee: options.assignee ?? null,
      p_due_date: options.due ?? null,
      p_command_key: randomUUID(),
    }),
  ) as { task_id: string; task_number: number }[];
  return rows[0]!;
}

const say = async (account: Account, channel: string, body: string, parent: string | null = null) =>
  ok(
    await rpc(account, "send_message", {
      p_channel: channel,
      p_parent: parent,
      p_body: body,
      p_client_id: randomUUID(),
    }),
  ) as string;

async function openPalette(page: Page) {
  const input = page.getByRole("combobox", { name: "Поиск по пространству" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(input).toBeVisible({ timeout: 1000 });
  }).toPass();
  return input;
}

const context = async (browser: Browser) =>
  (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();

const today = (zone: string, shift = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(
    new Date(Date.now() + shift * 86_400_000),
  );

test("A21: поиск по слову, номеру и сообщению, устаревший ответ не подменяет выдачу", async ({
  page,
}) => {
  const { owner, project, channel, base, workspace } = await setup();
  const cart = await task(owner, project, "Корзина на телефоне");
  await task(owner, project, "Оплата картой", { description: "Проверить кнопку оплаты" });
  const message = await say(owner, channel, "Договорились про баннер на главной странице");
  ok(
    await rpc(owner, "create_document", {
      p_workspace: workspace.id,
      p_project: null,
      p_parent: null,
      p_title: "Правила доставки",
      p_content: null,
      p_command_key: randomUUID(),
    }),
  );
  await openAs(page, owner, `${base}/today`);

  const input = await openPalette(page);
  const options = page.getByRole("listbox", { name: "Результаты поиска" }).getByRole("option");

  // Русское слово в другой форме.
  await input.fill("телефоны");
  await expect(options.filter({ hasText: "Корзина на телефоне" })).toBeVisible();

  // Ответ на первый запрос придёт позже второго.
  await page.route("**/rpc/search_workspace", async (route) => {
    if (route.request().postData()?.includes("баннер")) {
      await new Promise((done) => setTimeout(done, 1500));
    }
    await route.continue().catch(() => {});
  });
  await input.fill("баннер");
  await page.waitForRequest((request) => request.postData()?.includes("баннер") ?? false);
  await input.fill("доставка");
  await expect(options.filter({ hasText: "Правила доставки" })).toBeVisible();
  await page.waitForTimeout(1600);
  await expect(options.filter({ hasText: "Правила доставки" })).toBeVisible();
  await expect(options.filter({ hasText: "баннер" })).toHaveCount(0);
  await page.unroute("**/rpc/search_workspace");

  // Стрелки двигают выделение, Escape закрывает и возвращает фокус.
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(input).toBeHidden();

  // Номер задачи открывается по Enter.
  await openPalette(page);
  await input.fill(`WEB-${cart.task_number}`);
  await expect(options.first()).toContainText("Корзина на телефоне");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/tasks/${cart.task_id}$`));

  // Фрагмент сообщения ведёт к нему в канале.
  await openPalette(page);
  await input.fill("баннер на глав");
  await expect(options.first()).toContainText("Канал «Общий»");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/chat/${channel}\\?message=${message}$`));
  await expect(page.locator(`[data-message="${message}"]`)).toBeInViewport();
});

test("страница поиска: фильтры и страницы по 25 хранятся в адресе", async ({ page }) => {
  const { owner, member, project, channel, base } = await setup();
  for (let n = 1; n <= 27; n++) await task(owner, project, `Макет экрана ${n}`);
  await say(member, channel, "Макет обсудим завтра");
  await openAs(page, owner, `${base}/search`);

  await page.getByRole("searchbox", { name: "Поисковый запрос" }).fill("макет");
  const results = page.getByRole("list", { name: "Результаты" }).getByRole("listitem");
  await expect(results).toHaveCount(25);
  await page.getByRole("button", { name: "Показать ещё" }).click();
  await expect(results).toHaveCount(28);

  await page.getByRole("button", { name: "Сообщения" }).click();
  await expect(results).toHaveCount(1);
  await expect(results.locator("mark")).toHaveText("Макет");
  await page.getByRole("button", { name: "Всё" }).click();
  await page.getByLabel("Автор").selectOption({ label: "Денис Соколов" });
  await expect(results).toHaveCount(1);
  await expect(page).toHaveURL(/q=.*author=/);
  await page.reload();
  await expect(results).toHaveCount(1);
  await expect(page.getByLabel("Автор")).toHaveValue(member.id);
});

test("A16, A27: скрытое сообщение не находится, разметка в выдаче остаётся текстом", async ({
  page,
}) => {
  const { owner, project, channel, base } = await setup();
  // В выдержке PostgreSQL отбрасывает теги, а в названии они показываются как есть.
  await task(owner, project, '<img src=x onerror="window.hacked=1"> вставка', {
    description: '<img src=x onerror="window.hacked=1"> проверка',
  });
  const secret = await say(owner, channel, "Одноразовая фраза перламутр");
  await openAs(page, owner, `${base}/search?q=${encodeURIComponent("вставка проверка")}`);
  const results = page.getByRole("list", { name: "Результаты" }).getByRole("listitem");
  await expect(results).toContainText("<img src=x onerror=");
  await expect(page.locator("main img[src='x']")).toHaveCount(0);
  expect(await page.evaluate(() => (window as { hacked?: number }).hacked)).toBeUndefined();

  const field = page.getByRole("searchbox", { name: "Поисковый запрос" });
  await field.fill("перламутр");
  await expect(results.locator("mark")).toHaveText("перламутр");
  ok(await rpc(owner, "hide_message", { p_message: secret, p_reason: "Проверка модерации" }));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ничего не найдено" })).toBeVisible();
});

test("A22: назначение и ответ открываются по ссылкам, счётчики двух вкладок совпадают", async ({
  browser,
}) => {
  const { owner, member, project, channel, base } = await setup();
  const first = await context(browser);
  await openAs(first, member, `${base}/inbox`);
  const second = await first.context().newPage();
  await second.goto(`${base}/today`);
  const badge = (page: Page) => page.getByRole("link", { name: /^Уведомления/ });
  await expect(first.getByRole("heading", { name: "Новых уведомлений нет" })).toBeVisible();

  const assigned = await task(owner, project, "Форма оплаты", { assignee: member.id });
  const root = await say(member, channel, "Кто проверит макет?");
  const reply = await say(owner, channel, "Проверю сегодня", root);

  const rows = first.locator("main li[data-unread]");
  await expect(rows).toHaveCount(2);
  if (!test.info().project.use.isMobile) {
    await expect(badge(first)).toHaveAccessibleName(/2 непрочитанных/);
    await expect(badge(second)).toHaveAccessibleName(/2 непрочитанных/);
  }

  await rows.filter({ hasText: "Форма оплаты" }).getByRole("link").click();
  await expect(first).toHaveURL(new RegExp(`/tasks/${assigned.task_id}$`));
  await expect(first.getByRole("heading", { level: 1, name: /Форма оплаты/ })).toBeVisible();
  if (!test.info().project.use.isMobile) {
    await expect(badge(second)).toHaveAccessibleName(/1 непрочитанных/);
  }

  await first.goto(`${base}/inbox?filter=unread`);
  await expect(rows).toHaveCount(1);
  await rows.getByRole("link", { name: /отвечает вам/ }).click();
  await expect(first).toHaveURL(new RegExp(`message=${reply}$`));
  await expect(first.getByRole("complementary", { name: "Ветка" })).toContainText(
    "Проверю сегодня",
  );
  await expect
    .poll(() => select(member, "notifications?select=id&read_at=is.null"))
    .toHaveLength(0);
  await first.context().close();
});

test("входящие: отметка прочтения, «Прочитать всё» и отключённый тип", async ({ page }) => {
  const { owner, member, project, base } = await setup();
  await task(owner, project, "Первая", { assignee: member.id });
  await task(owner, project, "Вторая", { assignee: member.id });
  await openAs(page, member, `${base}/inbox`);
  const rows = page.locator("main li[data-unread]");
  await expect(rows).toHaveCount(2);
  await rows.first().getByRole("button", { name: "Отметить прочитанным" }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: "Отметить непрочитанным" }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Прочитать всё" }).click();
  await expect(rows).toHaveCount(0);

  await page.goto(`${base}/settings?tab=notifications`);
  const toggle = page.getByRole("switch", { name: "Назначение задачи" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect
    .poll(() => select(member, "notification_preferences?select=kind&enabled=is.false"))
    .toHaveLength(1);
  await task(owner, project, "Третья", { assignee: member.id });
  expect(await select(member, "notifications?select=id")).toHaveLength(2);
});

test("A23: пропущенное напоминание догоняется один раз и не приходит по завершённой", async ({
  page,
}) => {
  const { owner, member, project, base, workspace } = await setup();
  const due = today("Europe/Moscow");
  await task(owner, project, "Срок сегодня", { assignee: member.id, due });
  await task(owner, project, "Уже готово", { assignee: member.id, due, status: "done" });
  // Обработчик пропустил 09:00 и запускается дважды в тот же день.
  const late = `(('${due} 15:00')::timestamp at time zone 'Europe/Moscow')`;
  sql(`select private.send_due_reminders(${late}); select private.send_due_reminders(${late})`);
  expect(
    await select(member, `notifications?select=id&kind=eq.due&workspace_id=eq.${workspace.id}`),
  ).toHaveLength(1);
  await openAs(page, member, `${base}/inbox`);
  const reminder = page.locator("main li").filter({ hasText: "Сегодня срок задачи" });
  await expect(reminder).toHaveCount(1);
  await expect(reminder).toContainText("Срок сегодня");
});

test("A24: сроки считаются по зоне команды, а не профиля", async ({ page }) => {
  const { owner, member, project, base, workspace } = await setup();
  // Команда живёт на 25–26 часов раньше профиля: даты всегда различаются.
  sql(
    `update public.workspaces set timezone = 'Pacific/Kiritimati' where id = '${workspace.id}';
     update public.profiles set timezone = 'Pacific/Pago_Pago' where user_id = '${member.id}'`,
  );
  const teamToday = today("Pacific/Kiritimati");
  const teamYesterday = today("Pacific/Kiritimati", -1);
  await task(owner, project, "Срок сегодня у команды", { assignee: member.id, due: teamToday });
  await task(owner, project, "Срок вчера у команды", { assignee: member.id, due: teamYesterday });
  await task(owner, project, "Когда-нибудь", { assignee: member.id });

  await openAs(page, member, `${base}/my-tasks`);
  const group = (name: string) => page.getByRole("main").getByRole("region", { name });
  await expect(group("Просрочено")).toContainText("Срок вчера у команды");
  await expect(group("Сегодня")).toContainText("Срок сегодня у команды");
  await expect(group("Без срока")).toContainText("Когда-нибудь");

  await page.goto(`${base}/today`);
  // Просроченная стоит первой, сегодняшняя за ней, задача без срока сюда не входит.
  const list = group("Сначала это").getByRole("listitem");
  await expect(list).toHaveCount(2);
  await expect(list.nth(0)).toContainText("Срок вчера у команды");
  await expect(list.nth(1)).toContainText("Срок сегодня у команды");
  await page
    .getByRole("main")
    .getByRole("link", { name: /Мои просроченные/ })
    .click();
  await expect(page).toHaveURL(/show=overdue$/);
  await expect(page.getByRole("main").getByRole("region")).toHaveCount(1);
});

test("«Сегодня»: задачи недели разложены по дням, дальние в неё не входят", async ({ page }) => {
  const { owner, project, base } = await setup();
  const day = (shift: number) => today("Europe/Moscow", shift);
  await task(owner, project, "Сделать сейчас", { assignee: owner.id, due: day(0) });
  await task(owner, project, "Завтрашняя", { assignee: owner.id, due: day(1) });
  await task(owner, project, "Через пять дней", { assignee: owner.id, due: day(5) });
  await task(owner, project, "Через месяц", { assignee: owner.id, due: day(30) });
  await openAs(page, owner, `${base}/today`);
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Сделать сейчас" })).toHaveCount(1);
  const first = main.getByRole("region", { name: "Сначала это" });
  await expect(first.getByRole("listitem")).toHaveCount(1);
  await expect(first).toContainText("Сделать сейчас");
  const week = main.getByRole("region", { name: "Ближайшие 7 дней" });
  await expect(week.getByRole("heading", { level: 3 })).toHaveCount(2);
  await expect(week.getByRole("heading", { level: 3 }).first()).toContainText("Завтра");
  await expect(week).toContainText("Через пять дней");
  await expect(week).not.toContainText("Через месяц");
});

test("быстрый перенос срока меняет группу задачи", async ({ page }) => {
  const { owner, project, base } = await setup();
  await task(owner, project, "Перенести", {
    assignee: owner.id,
    due: today("Europe/Moscow", -1),
  });
  await openAs(page, owner, `${base}/my-tasks`);
  await page.getByRole("button", { name: "Перенести срок WEB-1" }).click();
  await page.getByRole("menuitem", { name: "Завтра" }).click();
  await expect(page.getByRole("region", { name: "Позже" })).toContainText("Перенести");
  const [row] = await select<{ due_date: string }>(
    owner,
    `tasks?select=due_date&project_id=eq.${project}`,
  );
  expect(row?.due_date).toBe(today("Europe/Moscow", 1));
});

test("первый запуск: пример загружается только по нажатию", async ({ page }) => {
  const owner = await createAccount("first", "Анна Белова");
  const workspace = await createWorkspace(owner, "Новая команда");
  await openAs(page, owner, `/w/${workspace.slug}/today`);
  const start = page.getByRole("region", { name: "С чего начать" });
  await expect(start.getByRole("button", { name: "Создать проект" })).toBeVisible();
  await expect(start.getByRole("link", { name: "Пригласить" })).toBeVisible();
  expect(await select(owner, "projects?select=id")).toHaveLength(0);
  await start.getByRole("button", { name: "Загрузить пример" }).click();
  await expect(page).toHaveURL(/\/projects\/WEB$/);
  expect(await select(owner, "tasks?select=id")).toHaveLength(5);
  await page.goto(`/w/${workspace.slug}/today`);
  await expect(page.getByRole("region", { name: "Сначала это" })).toContainText(
    "Показать кнопку оформления заказа",
  );
  await expect(start).toHaveCount(0);
});

test("присутствие: две вкладки считаются за одного человека, «печатает» исчезает", async ({
  browser,
}) => {
  const { owner, member, channel, base } = await setup();
  const mine = await context(browser);
  const other = await context(browser);
  await openAs(mine, owner, `${base}/chat/${channel}`);
  await openAs(other, member, `${base}/chat/${channel}`);
  const twin = await other.context().newPage();
  await twin.goto(`${base}/chat/${channel}`);

  const audience = mine.getByText("2 участника, 2 в сети");
  await expect(audience).toBeVisible();
  await expect(audience).toHaveAttribute("title", /Мария Рогова/);
  await expect(audience).toHaveAttribute("title", /Денис Соколов/);
  await expect(async () => {
    await other.getByLabel("Сообщение в «Общий»").pressSequentially("Да");
    await expect(mine.getByText("Денис Соколов печатает…")).toBeVisible({ timeout: 1500 });
  }).toPass();
  await expect(mine.getByText("Денис Соколов печатает…")).toBeHidden({ timeout: 8000 });

  // Исключённый участник теряет доступ в открытой вкладке.
  const [row] = await select<{ workspace_id: string }>(owner, "workspaces?select=workspace_id:id");
  ok(await rpc(owner, "remove_member", { p_workspace: row!.workspace_id, p_user: member.id }));
  await expect(twin).toHaveURL(/\/workspaces/);
  await expect(twin.getByText("Доступ к пространству закрыт")).toBeVisible();
  await mine.context().close();
  await other.context().close();
});

test("аватар: загрузка, отказ по формату и удаление", async ({ page }) => {
  const { owner, base } = await setup();
  await openAs(page, owner, `${base}/settings`);
  const picker = page.getByLabel("Выбрать фото");
  await picker.setInputFiles({
    name: "photo.png",
    mimeType: "image/png",
    buffer: Buffer.from("это не картинка"),
  });
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await picker.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png() });
  const photo = page.getByRole("main").locator("img");
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(64);
  await page.getByRole("button", { name: "Удалить" }).click();
  await expect(photo).toHaveCount(0);
});

test("пустые личные экраны предлагают следующий шаг", async ({ page }) => {
  const { owner, base } = await setup();
  await openAs(page, owner, `${base}/my-tasks?show=review`);
  const main = page.getByRole("main");
  await main.getByRole("link", { name: "Показать все задачи" }).click();
  await expect(page).toHaveURL(/\/my-tasks$/);
  await main.getByRole("button", { name: "Создать задачу" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Исполнитель")).toHaveValue(owner.id);
  await dialog.getByLabel("Название").fill("Моя первая");
  await dialog.getByRole("button", { name: "Создать задачу" }).click();
  await expect(main.getByRole("link", { name: "Моя первая" })).toBeVisible();
  // Проект один, карточка сама не открылась: к ней ведёт кнопка уведомления.
  await page.getByRole("status").getByRole("button", { name: "Открыть" }).click();
  await expect(page).toHaveURL(/\/tasks\//);
  await page.goto(`${base}/inbox`);
  await expect(main.getByRole("link", { name: "Перейти в чаты" })).toBeVisible();
});
