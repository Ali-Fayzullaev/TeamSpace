import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  createAccount,
  createWorkspace,
  join,
  openAs,
  rpc,
  select,
  sql,
  type Account,
} from "./api";

/**
 * Эталоны внешнего вида (раздел 10.3 ТЗ): загруженные, пустые и ошибочные состояния в двух темах.
 * Данные и даты зафиксированы. Шрифты в системах рисуются по-разному, поэтому эталоны для Windows и
 * Linux хранятся отдельно. Обновить после намеренной правки дизайна: pnpm test:visual:update.
 */

test.use({ storageState: { cookies: [], origins: [] } });
test.skip(({ browserName }) => browserName !== "chromium", "Эталоны хранятся для Chromium");

function ok<T>(result: { status: number; body: unknown }): T {
  if (result.status >= 400) throw new Error(JSON.stringify(result.body));
  return result.body as T;
}

async function setup() {
  const [owner, designer] = await Promise.all([
    createAccount("visual", "Марина Волкова"),
    createAccount("visual", "Ева Соколова"),
  ]);
  const workspace = await createWorkspace(owner, "Студия Север");
  await join(owner, workspace.id, designer);
  const base = `/w/${workspace.slug}`;
  const key = () => randomUUID();
  const project = ok<string>(
    await rpc(owner, "create_project", {
      p_workspace: workspace.id,
      p_key: "WEB",
      p_name: "Запуск сайта",
      p_color: "blue",
      p_description: "Каталог, заказ и доставка.",
      p_lead: owner.id,
      p_command_key: key(),
    }),
  );
  const add = async (title: string, status: string, priority: string, who: Account | null) =>
    ok(
      await rpc(owner, "create_task", {
        p_project: project,
        p_title: title,
        p_description: "",
        p_status: status,
        p_priority: priority,
        p_assignee: who?.id ?? null,
        p_due_date: "2031-03-14",
        p_command_key: key(),
      }),
    );
  await add("Согласовать палитру и шрифты", "done", "normal", designer);
  await add("Проверить письмо о заказе", "review", "high", owner);
  await add("Уменьшить вес фотографий каталога", "in_progress", "urgent", owner);
  await add("Показать кнопку заказа на телефоне", "todo", "urgent", designer);
  await add("Собрать ответы на частые вопросы", "todo", "low", null);

  const [channel] = await select<{ id: string }>(
    owner,
    `channels?select=id&project_id=eq.${project}`,
  );
  const say = async (author: Account, body: string) =>
    ok(
      await rpc(author, "send_message", {
        p_channel: channel!.id,
        p_parent: null,
        p_body: body,
        p_client_id: key(),
      }),
    );
  await say(designer, "На телефоне кнопка заказа скрывается за нижней панелью.");
  await say(owner, "Вижу, беру в работу. Проверим на узком экране и с открытой клавиатурой.");
  const document = ok<string>(
    await rpc(owner, "create_document", {
      p_workspace: workspace.id,
      p_project: project,
      p_parent: null,
      p_title: "Оформление заказа на телефоне",
      p_content: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Что проверяем" }],
          },
          {
            type: "taskList",
            content: ["Экран 360 px", "Открытая клавиатура"].map((text, index) => ({
              type: "taskItem",
              attrs: { checked: index === 0 },
              content: [{ type: "paragraph", content: [{ type: "text", text }] }],
            })),
          },
        ],
      },
      p_command_key: key(),
    }),
  );
  sql(`update public.messages set created_at = '2025-03-12 09:00+03'::timestamptz
         + (case when author_id = '${owner.id}' then interval '12 minutes' else interval '0' end)
       where workspace_id = '${workspace.id}';
       insert into public.channel_reads (workspace_id, user_id, channel_id, last_read_at, last_read_id)
       select workspace_id, '${owner.id}', channel_id, created_at, id from public.messages
       where workspace_id = '${workspace.id}' order by created_at desc limit 1
       on conflict (user_id, channel_id) do nothing;`);
  const [task] = await select<{ id: string }>(
    owner,
    `tasks?select=id&project_id=eq.${project}&number=eq.4`,
  );
  return { owner, base, channel: channel!.id, document, task: task!.id };
}

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  // После свежей сборки картинка готовится дольше: без ожидания на снимке пустая рамка.
  await page.evaluate(() =>
    Promise.all(
      [...document.images]
        .filter((image) => {
          const { width, top } = image.getBoundingClientRect();
          return width > 0 && top < window.innerHeight;
        })
        .map((image) => image.decode().catch(() => {})),
    ),
  );
  await expect(page.locator("[aria-busy=true]:visible")).toHaveCount(0);
  // «Сохранено: 18:40» и даты истории меняются с каждым запуском, вместе с шириной строки.
  await page.addStyleTag({
    content:
      "main [data-status='saved'], [aria-labelledby='history-title'] ol { visibility: hidden }",
  });
  await expect(page).toHaveScreenshot(`${name}.png`, {
    animations: "disabled",
    caret: "hide",
    // Пропавший логотип — это меньше 0,2 % экрана: допуск должен быть строже.
    maxDiffPixels: 60,
    mask: [page.locator("main time")],
    maskColor: "#8a93a5",
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`эталоны: ${colorScheme === "light" ? "светлая" : "тёмная"} тема`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme });
    const name = (screen: string) => `${screen}-${colorScheme}`;

    // Живая сцена всё время чуть движется, двух одинаковых кадров у неё нет. Эталон снимаем с её
    // спокойной версии, саму сцену проверяет home.spec.ts.
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await shot(page, name("home"));
    await page.emulateMedia({ colorScheme, reducedMotion: null });

    // Ошибка: неверный пароль.
    await page.goto("/login");
    await page.getByLabel("Email").fill("visual@teamspace.local");
    await page.getByLabel("Пароль").fill("неверный-пароль");
    await page.getByRole("button", { name: "Войти" }).click();
    await expect(page.getByText("Неверный email или пароль.")).toBeVisible();
    await shot(page, name("login-error"));

    // Пустые состояния нового пространства.
    const newcomer = await createAccount("visual", "Нина Белова");
    const empty = await createWorkspace(newcomer, "Новая команда");
    await openAs(page, newcomer, `/w/${empty.slug}/projects`);
    await expect(page.locator("[data-connection=online]")).toBeAttached({ timeout: 15_000 });
    await shot(page, name("projects-empty"));
    await page.goto(`/w/${empty.slug}/docs`);
    await expect(page.locator("[data-connection=online]")).toBeAttached({ timeout: 15_000 });
    await shot(page, name("docs-empty"));

    // Загруженные экраны.
    const { owner, base, channel, document, task } = await setup();
    await page.context().clearCookies();
    await openAs(page, owner, `${base}/projects/WEB?view=board`);
    for (const [screen, path] of [
      ["board", "/projects/WEB?view=board"],
      ["list", "/projects/WEB?view=list"],
      ["task", `/tasks/${task}`],
      ["chat", `/chat/${channel}`],
      ["document", `/docs/${document}`],
      // Недоступный материал: ответ одинаков для чужого и несуществующего.
      ["unavailable", "/tasks/00000000-0000-4000-8000-000000000000"],
    ] as const) {
      await page.goto(base + path);
      await expect(page.locator("[data-connection=online]")).toBeAttached({ timeout: 15_000 });
      await page.waitForLoadState("networkidle");
      await shot(page, name(screen));
    }
  });
}
