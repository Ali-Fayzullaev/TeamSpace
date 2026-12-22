import { expect, test } from "@playwright/test";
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
  // Снимки интерфейса загрузились, а страница не шире экрана.
  const image = page.getByRole("img").first();
  await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth ?? 1))
    .toBeGreaterThan(0);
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
