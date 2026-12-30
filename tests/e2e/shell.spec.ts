import { expect, test } from "@playwright/test";
import { E2E_EMAIL, E2E_PASSWORD, E2E_WORKSPACE_NAME, E2E_WORKSPACE_SLUG } from "./global-setup";

test.describe("Дизайн-система", () => {
  test("переключает тему и сохраняет выбор", async ({ page }) => {
    await page.goto("/design");
    await page.getByRole("radio", { name: "Тёмная" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("radio", { name: "Светлая" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("окно подтверждения закрывается по Escape и возвращает фокус", async ({ page }) => {
    await page.goto("/design");
    const trigger = page.getByRole("button", { name: "Открыть окно" });
    await trigger.click();
    await expect(page.getByRole("dialog", { name: "Удалить задачу?" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
});

test.describe("Оболочка пространства", () => {
  test("«Сегодня» показывает нулевое состояние без выдуманных данных", async ({ page }) => {
    await page.goto("/w/e2e-studio/today");
    await expect(page.getByRole("heading", { level: 1, name: "Сегодня" })).toBeVisible();
    // Проектов ещё нет: только первые шаги, без пустых чисел и столбиков.
    await expect(page.getByRole("region", { name: "С чего начать" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Ближайшие 7 дней" })).toHaveCount(0);
  });

  test("участники показывают владельца пространства", async ({ page }) => {
    await page.goto(`/w/${E2E_WORKSPACE_SLUG}/members`);
    await expect(page.getByRole("heading", { level: 1, name: "Участники" })).toBeVisible();
    const roster = page.getByRole("region", { name: "Состав" });
    await expect(roster.getByText("Елена Тестова")).toBeVisible();
    await expect(roster.getByText("Владелец").first()).toBeVisible();
  });

  test("неизвестное пространство показывает нейтральную страницу", async ({ page }) => {
    await page.goto("/w/chuzhoe-prostranstvo/today");
    await expect(page.getByRole("heading", { name: "Материал недоступен" })).toBeVisible();
    await expect(page.getByText(E2E_WORKSPACE_NAME)).toHaveCount(0);
  });

  test("палитра Ctrl/Cmd+K открывает раздел клавиатурой", async ({ page }) => {
    await page.goto("/w/e2e-studio/today");
    const dialog = page.getByRole("dialog", { name: "Поиск по пространству" });
    // Обработчик подключается после гидратации, поэтому повторяем нажатие до открытия.
    await expect(async () => {
      await page.keyboard.press("ControlOrMeta+k");
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.getByRole("combobox", { name: "Поиск по пространству" }).fill("Мои задачи");
    await expect(page.getByRole("option", { name: "Мои задачи" })).toBeVisible();
    // Enter не срабатывает, пока идёт поиск по содержимому.
    await expect(page.getByText("ничего не найдено")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/w\/e2e-studio\/my-tasks$/);
  });
});

test.describe("Адаптивность", () => {
  test("на телефоне доступно нижнее меню и меню «Ещё»", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Проверка только для телефона");
    await page.goto("/w/e2e-studio/today");
    const nav = page.getByRole("navigation", { name: "Основная навигация" });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveCount(4);
    await page.getByRole("button", { name: "Ещё" }).click();
    await expect(page.getByRole("dialog", { name: "Разделы" })).toBeVisible();
  });

  test("на десктопе боковая панель видна, нижнего меню нет", async ({ page, isMobile }) => {
    test.skip(isMobile, "Проверка только для десктопа");
    await page.goto("/w/e2e-studio/today");
    await expect(page.getByRole("complementary", { name: "Боковая панель" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Основная навигация" })).toBeHidden();
  });

  test("боковая панель сжимается до значков и помнит ширину", async ({ page, isMobile }) => {
    test.skip(isMobile, "Проверка только для десктопа");
    await page.goto("/w/e2e-studio/today");
    const edge = page.getByRole("separator", { name: "Ширина боковой панели" });
    await edge.focus();
    await page.keyboard.press("Home");
    await expect(edge).toHaveAttribute("aria-valuenow", "88");
    await page.goto("/w/e2e-studio/projects");
    await expect(edge).toHaveAttribute("aria-valuenow", "88");
    await edge.focus();
    await page.keyboard.press("End");
    await expect(edge).toHaveAttribute("aria-valuenow", "360");
  });

  test("после входа Tab начинает с верха новой страницы", async ({ browser }) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    await page.goto("/login?next=/w/e2e-studio/today");
    await page.getByLabel("Email").fill(E2E_EMAIL);
    await page.getByLabel("Пароль").fill(E2E_PASSWORD);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.locator("#content")).toBeVisible();
    await page.keyboard.press("Tab");
    // Первая в порядке обхода — ссылка «К содержимому», в Safari без настройки — кнопка «Создать».
    await expect(page.locator(":focus")).toHaveAccessibleName(/^(К содержимому|Создать)$/);
    await context.close();
  });

  test("клавиатура доходит до раздела в боковой панели", async ({
    page,
    isMobile,
    browserName,
  }) => {
    test.skip(isMobile, "Проверка только для десктопа");
    test.skip(browserName === "webkit" && process.platform === "win32", "Tab минует ссылки");
    await page.goto("/w/e2e-studio/today");
    const sidebarLink = page
      .getByRole("complementary", { name: "Боковая панель" })
      .getByRole("link", { name: "Проекты" });
    await page.keyboard.press("Tab");
    for (
      let i = 0;
      i < 10 && !(await sidebarLink.evaluate((el) => el === document.activeElement));
      i++
    ) {
      await page.keyboard.press("Tab");
    }
    await expect(sidebarLink).toBeFocused();
  });
});

test("каждый пункт навигации открывается без ошибки", async ({ page }) => {
  const segments = [
    "today",
    "my-tasks",
    "projects",
    "chat",
    "docs",
    "inbox",
    "search",
    "members",
    "settings",
  ];
  for (const segment of segments) {
    const response = await page.goto(`/w/e2e-studio/${segment}`);
    expect(response?.status(), segment).toBeLessThan(400);
    await expect(page.locator("h1").filter({ visible: true }).first(), segment).toBeVisible();
  }
});
