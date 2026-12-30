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

/** Ждём живую сцену и прокручиваем её до доли пути. */
async function scrollScene(page: Page, share: number) {
  await expect(page.locator("#opening[data-live]")).toBeAttached();
  await page.evaluate((part) => {
    const scene = document.getElementById("opening")!;
    window.scrollTo(0, (scene.offsetHeight - window.innerHeight) * part);
  }, share);
}

test("сцена на главной: прокрутка ведёт сообщение от доски до «Готово» и обратно", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const key = page.locator("[data-item=key]");
  const title = page.getByRole("heading", { name: "Итог виден там, где начали" });
  const box = async () => (await key.boundingBox())!;

  await expect(page.locator("#opening[data-live]")).toBeAttached();
  await expect(key).toHaveAttribute("data-status", "todo");
  await expect(title).not.toBeInViewport();

  // Сообщение стало карточкой, рядом видна подсказка первого шага.
  await scrollScene(page, 0.36);
  await expect(key.getByText("Добавить адрес доставки в письмо")).toHaveCSS("opacity", "1");
  await expect(page.getByRole("heading", { name: "Сообщение становится задачей" })).toBeVisible();

  await scrollScene(page, 1);
  await expect(key).toHaveAttribute("data-status", "done");
  await expect(title).toBeInViewport();
  await expect(key.getByText("Готово", { exact: true }).last()).toBeInViewport();
  // Карточка вернулась туда, где стоит исходное сообщение, и не закрыла заголовок.
  const place = (await page.locator("[data-part=echo]").boundingBox())!;
  await expect.poll(async () => Math.abs((await box()).x - place.x)).toBeLessThan(3);
  await expect.poll(async () => Math.abs((await box()).y - place.y)).toBeLessThan(3);

  // Обратная прокрутка отматывает рассказ, кнопка снова на месте.
  await scrollScene(page, 0);
  await expect(key).toHaveAttribute("data-status", "todo");
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
});

test("главная: с клавиатуры кнопка входа доступна и после прокрутки сцены", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await scrollScene(page, 0.5);
  const enter = page.getByRole("button", { name: "Попробовать без регистрации" }).first();
  await enter.focus();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(enter).toBeInViewport({ ratio: 1 });
});

test("главная без движения и без скриптов показывает всё готовым", async ({ page, browser }) => {
  const still = await browser.newContext({ javaScriptEnabled: false });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const view of [page, await still.newPage()]) {
    await view.goto("/");
    await expect(
      view.getByRole("button", { name: "Попробовать без регистрации" }).first(),
    ).toBeInViewport({ ratio: 1 });
    for (const name of [
      "Сообщение становится задачей",
      "Условия лежат рядом",
      "Итог виден там, где начали",
      "Доска и список",
    ]) {
      await expect(view.getByRole("heading", { name })).toBeVisible();
    }
    await expect(view.locator("[data-part=echo]")).toContainText("WEB-11Готово");
    await expect(view.locator("#opening[data-live]")).toHaveCount(0);
  }
  await still.close();
});
