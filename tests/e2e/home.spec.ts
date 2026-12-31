import { expect, test, type Page } from "@playwright/test";
import { createAccount, createWorkspace, openAs } from "./api";

test.use({ storageState: { cookies: [], origins: [] } });

test("главная: гость видит продукт, вошедший попадает в последнее пространство", async ({
  page,
}) => {
  const failed: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Войти" }).first()).toHaveAttribute("href", "/login");
  await expect(page.getByRole("contentinfo")).toContainText("TeamSpace, личный проект");
  await expect(page.getByRole("link", { name: "Код на GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/Ali-Fayzullaev/TeamSpace",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  expect(failed).toEqual([]);

  const owner = await createAccount("home", "Марина Волкова");
  const first = await createWorkspace(owner, "Первая студия");
  const second = await createWorkspace(owner, "Вторая студия");

  await openAs(page, owner, `/w/${second.slug}/today`);
  await expect(page.locator("#content")).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/w/${second.slug}/today$`));

  await page.goto(`/w/${first.slug}/today`);
  await expect(page.locator("#content")).toBeVisible();
  await expect
    .poll(async () => (await page.context().cookies()).some((c) => c.value === first.slug))
    .toBe(true);
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/w/${first.slug}/today$`));
});

/** Прокручивает рассказ до места от 0 (утро) до 5 («Сделано.»). */
async function scrollStory(page: Page, place: number) {
  await page.evaluate((t) => {
    const story = document.getElementById("story")!;
    const stage = document.querySelector<HTMLElement>("[data-stage]")!;
    window.scrollTo(0, story.offsetTop + ((story.offsetHeight - stage.offsetHeight) * t) / 5);
  }, place);
}
const text = (page: Page, index: number) => page.locator(`[data-text-of="${index}"]`);
const enter = (page: Page) => page.getByRole("button", { name: "Попробовать без регистрации" });
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const SCENES = [
  [1.45, 1, "Тимур пишет в чат"],
  [1.95, 2, "Сообщение становится задачей"],
  [3.3, 3, "Все видят, где она сейчас"],
  [4.5, 4, "Ответ приходит туда, где начали"],
  [5, 5, "Сделано."],
] as const;

test("рассказ на главной: прокрутка ведёт сообщение от утра до «Готово» и обратно", async ({
  page,
}) => {
  test.slow();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "no-preference", colorScheme: "dark" });
  await page.goto("/");

  // Заголовок и кнопка есть сразу. Рассказ начинается утром, даже если в системе тёмная тема.
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await expect(enter(page).first()).toBeInViewport({ ratio: 1 });
  expect(await theme(page)).toBe("light");
  const chat = page.locator('[data-window="chat"]');
  await expect(chat).toHaveCSS("opacity", "1", { timeout: 15_000 });

  for (const [place, index, title] of SCENES) {
    await scrollStory(page, place);
    await expect(text(page, index)).toHaveCSS("opacity", "1", { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeInViewport();
    await expect(text(page, index - 1)).toHaveCSS("opacity", "0");
  }
  expect(await theme(page)).toBe("dark");
  // Карточка дошла до последней колонки, а под сообщением стоит «Готово».
  await expect(page.locator('[data-window="board"] [data-count]').last()).toHaveText("3");
  await expect(page.locator('[data-part="back"]')).toHaveAttribute("data-status", "done");

  await scrollStory(page, 0);
  await expect(text(page, 0)).toHaveCSS("opacity", "1", { timeout: 15_000 });
  expect(await theme(page)).toBe("light");

  // На остальных страницах снова тема человека.
  await page.getByRole("link", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(() => theme(page)).toBe("dark");
  expect(errors).toEqual([]);
});

test("главная: с клавиатуры кнопка входа доступна из любого места рассказа", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(enter(page).first()).toBeEnabled();
  await scrollStory(page, 1.95);
  await expect(text(page, 2)).toHaveCSS("opacity", "1", { timeout: 15_000 });
  await enter(page).first().focus();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(text(page, 0)).toHaveCSS("opacity", "1");
  await expect(enter(page).first()).toBeInViewport({ ratio: 1 });
  await enter(page).nth(1).focus();
  await expect(text(page, 5)).toHaveCSS("opacity", "1", { timeout: 15_000 });
  await expect(enter(page).nth(1)).toBeInViewport({ ratio: 1 });
});

test("главная: живые блоки под рассказом работают", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(enter(page).first()).toBeEnabled();
  await page.getByRole("heading", { name: "Остальное тоже рядом" }).scrollIntoViewIfNeeded();

  await page.getByRole("checkbox", { name: "Письмо без картинок" }).check();
  await expect(page.getByText("Сделано 3 из 4")).toBeVisible();

  await page.getByPlaceholder("Например, адрес").fill("план");
  const found = page.getByRole("article").filter({ hasText: "Поиск по всему сразу" });
  await expect(found.getByRole("listitem")).toHaveCount(1);

  const day = page.getByRole("button", { name: "Утро" });
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => theme(page)).toBe("light");
  await page.getByRole("button", { name: "Вечер" }).click();
  await expect.poll(() => theme(page)).toBe("dark");
});

test("главная без движения: сцены просто сменяются, камера не летит", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(enter(page).first()).toBeEnabled();
  const world = () => page.locator("[data-world]").evaluate((el) => el.style.transform);
  await scrollStory(page, 1.9);
  await expect(text(page, 2)).toHaveCSS("opacity", "1");
  const before = await world();
  await scrollStory(page, 2.1);
  await page.waitForTimeout(300);
  expect(await world()).toBe(before);
  await scrollStory(page, 5);
  await expect(text(page, 5)).toHaveCSS("opacity", "1");
});

test("главная без скриптов показывает весь рассказ и кнопки", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(enter(page).first()).toBeInViewport({ ratio: 1 });
  for (const [, index, title] of SCENES) {
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(text(page, index)).toHaveCSS("opacity", "1");
  }
  await expect(page.locator('[data-window="chat"]')).toHaveCSS("opacity", "1");
  await context.close();
});
