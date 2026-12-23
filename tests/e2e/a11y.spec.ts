import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createAccount, createWorkspace, openAs, rpc, select, type Account } from "./api";
import { E2E_PASSWORD } from "./global-setup";

test.use({ storageState: { cookies: [], origins: [] } });

function ok<T>(result: { status: number; body: unknown }): T {
  if (result.status >= 400) throw new Error(JSON.stringify(result.body));
  return result.body as T;
}

/** Пространство с примером: проект, задачи с разными статусами, документ и сообщение. */
async function setup() {
  const owner = await createAccount("a11y", "Мария Рогова");
  const workspace = await createWorkspace(owner, "Студия доступности");
  ok(
    await rpc(owner, "create_sample_project", {
      p_workspace: workspace.id,
      p_command_key: randomUUID(),
    }),
  );
  return { owner, workspace, base: `/w/${workspace.slug}` };
}

const first = async (account: Account, query: string) =>
  (await select<{ id: string }>(account, query))[0]!.id;

/** Ноль нарушений уровня critical и serious (раздел 10.2 ТЗ). */
async function expectAccessible(page: Page, name: string) {
  // Скрытые Next страницы и анимации появления не проверяем: ждём, пока экран успокоится.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))),
  );
  // Заголовок вкладки приходит отдельной частью потока, иногда позже самого экрана.
  await expect(page).toHaveTitle(/\S/);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const blocking = violations
    .filter(({ impact }) => impact === "critical" || impact === "serious")
    .map(({ id, nodes }) => ({
      id,
      nodes: nodes.slice(0, 4).map(({ html, failureSummary }) => ({ html, failureSummary })),
    }));
  expect(blocking, name).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  const theme = colorScheme === "light" ? "светлая тема" : "тёмная тема";
  test.describe(theme, () => {
    test.use({ colorScheme });

    test("axe: ключевые экраны без серьёзных нарушений", async ({ page }) => {
      test.setTimeout(150_000);
      const { owner, workspace, base } = await setup();
      await page.goto("/login");
      await expect(page.getByLabel("Email")).toBeVisible();
      await expectAccessible(page, "вход");
      await openAs(page, owner, `${base}/today`);

      const task = await first(
        owner,
        `tasks?select=id&workspace_id=eq.${workspace.id}&number=eq.1`,
      );
      const doc = await first(owner, `documents?select=id&workspace_id=eq.${workspace.id}`);
      const channel = await first(
        owner,
        `channels?select=id&workspace_id=eq.${workspace.id}&project_id=not.is.null`,
      );
      // Чат со всем, что в нём бывает: закреплённая строка и ответ с цитатой.
      const source = await first(
        owner,
        `messages?select=id&channel_id=eq.${channel}&parent_id=is.null`,
      );
      ok(await rpc(owner, "set_message_pin", { p_message: source, p_pinned: true }));
      ok(await rpc(owner, "set_channel_pin", { p_channel: channel, p_pinned: true }));
      ok(
        await rpc(owner, "send_message", {
          p_channel: channel,
          p_parent: null,
          p_body: "Отвечаю здесь",
          p_client_id: randomUUID(),
          p_uploads: [],
          p_quote: source,
        }),
      );
      const screens: [string, string][] = [
        ["Сегодня", "today"],
        ["Мои задачи", "my-tasks"],
        ["Уведомления", "inbox"],
        ["Проекты", "projects"],
        ["Доска", "projects/WEB?view=board"],
        ["Список", "projects/WEB?view=list"],
        ["Карточка", `tasks/${task}`],
        ["Чаты", "chat"],
        ["Чат", `chat/${channel}`],
        ["Документы", "docs"],
        ["Документ", `docs/${doc}`],
        ["Поиск", "search?q=заказ"],
        ["Участники", "members"],
        ["Профиль", "settings?tab=profile"],
        ["Настройки уведомлений", "settings?tab=notifications"],
        ["Настройки пространства", "settings?tab=workspace"],
      ];
      for (const [name, path] of screens) {
        await page.goto(`${base}/${path}`);
        await expect(page.locator("[data-connection=online]")).toBeAttached({ timeout: 15_000 });
        await expect(page.locator("main [aria-busy=true]")).toHaveCount(0);
        await expectAccessible(page, name);
      }
    });

    test("A29: вход, поиск, создание и закрытие задачи только с клавиатурой", async ({
      page,
      isMobile,
      browserName,
    }) => {
      test.skip(isMobile, "Клавиатурный проход — для настольного режима");
      // Сборка WebKit для Windows, как Safari без настройки, не ставит фокус на ссылки. В CI ставит.
      test.skip(browserName === "webkit" && process.platform === "win32", "Tab минует ссылки");
      const { owner, base } = await setup();

      /** У элемента с фокусом видна рамка: своя или у охватывающей карточки. */
      const focusVisible = async () =>
        expect(
          await page.evaluate(() => {
            const element = document.activeElement;
            // После последнего элемента фокус уходит в интерфейс браузера: это не потеря.
            if (!element || element === document.body) return "виден";
            const styles = [
              getComputedStyle(element),
              getComputedStyle(element, "::after"),
              ...[element.parentElement, element.parentElement?.parentElement]
                .filter((parent) => parent?.matches(":focus-within"))
                .map((parent) => getComputedStyle(parent!)),
            ];
            const shown = styles.some(
              (style) =>
                (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 1) ||
                style.boxShadow !== "none",
            );
            return shown ? "виден" : `нет рамки: ${element.outerHTML.slice(0, 160)}`;
          }),
        ).toBe("виден");
      /** Tab до нужного элемента. По пути рамка должна быть видна на каждом шаге. */
      const tabTo = async (name: RegExp) => {
        for (let i = 0; i < 60; i++) {
          await page.keyboard.press("Tab");
          await focusVisible();
          const label = await page.evaluate(() => {
            const element = document.activeElement as HTMLElement;
            const labels = (element as HTMLInputElement).labels;
            return (
              element.getAttribute("aria-label") ??
              labels?.[0]?.textContent ??
              element.textContent ??
              ""
            ).trim();
          });
          if (name.test(label)) return;
        }
        throw new Error(`Клавишей Tab не дойти до ${name}`);
      };

      await page.goto(`/login?next=${encodeURIComponent(`${base}/projects/WEB?view=board`)}`);
      await page.waitForLoadState("networkidle");
      await tabTo(/^Email$/);
      await page.keyboard.type(owner.email);
      await tabTo(/^Пароль$/);
      await page.keyboard.type(E2E_PASSWORD);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/projects\/WEB\?view=board$/);
      await expect(page.locator("[data-connection=online]")).toBeAttached({ timeout: 15_000 });

      // Ссылка в начале страницы пропускает меню.
      await tabTo(/^К содержимому$/);
      await expect(page.getByRole("link", { name: "К содержимому" })).toBeInViewport();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();

      // Создание: диалог принимает фокус, Escape и сохранение возвращают его кнопке.
      await tabTo(/^Добавить задачу$/);
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByLabel("Название")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(page.getByRole("button", { name: "Добавить задачу" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(dialog.getByLabel("Название")).toBeFocused();
      await page.keyboard.type("Клавиатурная задача");
      await tabTo(/^Создать задачу$/);
      await page.keyboard.press("Enter");
      await expect(dialog).toBeHidden();
      await expect(page.getByRole("button", { name: "Добавить задачу" })).toBeFocused();
      const card = page.getByRole("link", { name: "Клавиатурная задача" });
      await expect(card).toBeVisible();

      // Поиск находит задачу и открывает её.
      await page.keyboard.press("ControlOrMeta+k");
      const search = page.getByRole("combobox", { name: "Поиск по пространству" });
      await expect(search).toBeFocused();
      await page.keyboard.type("Клавиатурная");
      await expect(page.getByRole("option", { name: /Клавиатурная задача/ })).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/tasks\//);

      // Закрытие с доски: Alt и стрелка переносят карточку, фокус остаётся на ней.
      await page.goto(`${base}/projects/WEB?view=board`);
      await expect(page.locator("[data-connection=online]")).toBeAttached({ timeout: 15_000 });
      await tabTo(/^Клавиатурная задача$/);
      for (const status of ["В работе", "На проверке", "Готово"]) {
        await page.keyboard.press("Alt+ArrowRight");
        const column = page.getByRole("region", { name: status, exact: true });
        // Статус назван заголовком колонки, а не только цветом.
        await expect(column.getByRole("heading", { name: new RegExp(status) })).toBeVisible();
        await expect(column.getByRole("link", { name: "Клавиатурная задача" })).toBeFocused();
        await expect(page.getByText("Сохраняем…")).toHaveCount(0);
        await focusVisible();
      }
    });
  });
}
