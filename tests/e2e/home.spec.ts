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
  await expect(page.getByRole("contentinfo")).toContainText("Личный проект, Ali Fayzullaev");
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

/**
 * На серверах тестов нет видеокарты, и страница честно показывает картинки. Чтобы проверить живую
 * сцену, разрешаем браузеру рисовать её программно. Точек при этом в разы меньше: иначе проверка
 * занимает весь процессор и мешает соседним.
 */
async function allowSoftwareWebGL(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "devicePixelRatio", { get: () => 0.25 });
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      options?: object,
    ) {
      return original.call(this, type, { ...options, failIfMajorPerformanceCaveat: false });
    } as typeof original;
  });
}

/** Прокручивает рассказ до места от 0 (утро) до 4 (вечер). */
async function scrollStory(page: Page, place: number) {
  await page.evaluate((t) => {
    const story = document.getElementById("story")!;
    const stage = document.querySelector<HTMLElement>("[data-stage]")!;
    window.scrollTo(0, ((story.offsetHeight - stage.offsetHeight) * t) / 4);
  }, place);
}
const panel = (page: Page, index: number) => page.locator("[data-panel]").nth(index);

test("комната на главной: прокрутка ведёт рассказ от утра до «Готово» и обратно", async ({
  page,
}) => {
  test.slow();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await allowSoftwareWebGL(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");

  // Заголовок и кнопка есть сразу, сцена приходит позже.
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await expect(panel(page, 0)).toHaveCSS("opacity", "1");
  const canvas = page.locator("[data-view] canvas");
  await expect(page.locator("[data-stage][data-ready]")).toBeAttached({ timeout: 60_000 });
  await expect(canvas).toHaveCount(1);

  for (const [place, title] of [
    [1, "Тимур пишет в чат"],
    [2, "Сообщение становится задачей"],
    [3, "Все видят, где она сейчас"],
    [4, "Ответ приходит туда, где начали"],
  ] as const) {
    await scrollStory(page, place);
    await expect(panel(page, place)).toHaveCSS("opacity", "1", { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: title })).toBeInViewport();
    await expect(panel(page, place - 1)).toHaveCSS("opacity", "0");
  }
  await expect(page.locator("[data-landing][data-night]")).toBeAttached();

  await scrollStory(page, 0);
  await expect(panel(page, 0)).toHaveCSS("opacity", "1", { timeout: 30_000 });
  await expect(page.locator("[data-landing][data-night]")).toHaveCount(0);

  // При уходе со страницы сцена убирает за собой.
  await page.getByRole("link", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("[data-view] canvas")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("главная: с клавиатуры кнопка входа доступна из любого места рассказа", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    // Здесь важна только прокрутка, саму сцену не ждём.
    window.requestIdleCallback = () => 0;
  });
  await page.goto("/");
  await expect(panel(page, 4)).toHaveCSS("opacity", "0");
  await scrollStory(page, 2);
  await expect(panel(page, 2)).toHaveCSS("opacity", "1");
  const enter = page.getByRole("button", { name: "Попробовать без регистрации" });
  await enter.first().focus();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(enter.first()).toBeInViewport({ ratio: 1 });
  await enter.nth(1).focus();
  await expect(panel(page, 4)).toHaveCSS("opacity", "1");
  await expect(enter.nth(1)).toBeInViewport({ ratio: 1 });
});

test("главная без движения, без скриптов и без 3D показывает готовые картинки", async ({
  page,
  browser,
}) => {
  const still = await browser.newContext({ javaScriptEnabled: false });
  const flat = await browser.newPage();
  await flat.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const view of [page, await still.newPage(), flat]) {
    await view.goto("/");
    if (view === flat) await expect(view.locator("#story[data-still]")).toBeAttached();
    await expect(
      view.getByRole("button", { name: "Попробовать без регистрации" }).first(),
    ).toBeInViewport({ ratio: 1 });
    for (const name of [
      "Тимур пишет в чат",
      "Сообщение становится задачей",
      "Все видят, где она сейчас",
      "Ответ приходит туда, где начали",
    ]) {
      await expect(view.getByRole("heading", { name })).toBeVisible();
    }
    await expect(view.getByAltText(/под ним отметка «Готово»/)).toBeVisible();
    await expect(view.locator("canvas")).toHaveCount(0);
  }
  await still.close();
  await flat.close();
});
