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

test("сцена на главной: проигрывается один раз, заканчивается отметкой, повторяется по кнопке", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const story = page.getByRole("img", { name: /становится задачей/ });
  await story.scrollIntoViewIfNeeded();
  await expect(story).toHaveAttribute("data-state", "playing");
  // Человек не обязан ждать: итог открывается сразу.
  await page.getByRole("button", { name: "Сразу к итогу" }).click();
  await expect(story).toHaveAttribute("data-state", "done");
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect(story).toHaveAttribute("data-state", "playing");
  await expect(story).toHaveAttribute("data-state", "done", { timeout: 12_000 });
  await expect(page.getByRole("button", { name: "Повторить" })).toBeVisible();
});

test("сцена на главной без движения и без скриптов показывает готовый кадр", async ({
  page,
  browser,
}) => {
  const still = await browser.newContext({ javaScriptEnabled: false });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const view of [page, await still.newPage()]) {
    await view.goto("/");
    const story = view.getByRole("img", { name: /становится задачей/ });
    const shown = story.locator("span").filter({ hasText: /^(Создать задачу|К работе|Готово)$/ });
    const opacity = await shown.evaluateAll((nodes) =>
      nodes.map((node) => [node.textContent, getComputedStyle(node).opacity]),
    );
    expect(Object.fromEntries(opacity)).toEqual({
      "Создать задачу": "0",
      "К работе": "0",
      Готово: "1",
    });
    expect(await story.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
  }
  await still.close();
});
