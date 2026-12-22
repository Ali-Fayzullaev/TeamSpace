import { expect, test, type Page } from "@playwright/test";
import { createAccount, mailLink, passwordToken, uniqueEmail } from "./api";
import { E2E_PASSWORD } from "./global-setup";

// Каждый сценарий начинает гостем, без сохранённой сессии.
test.use({ storageState: { cookies: [], origins: [] } });

async function login(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Войти" }).click();
}

test("вход через форму возвращает на исходную страницу", async ({ page }) => {
  const user = await createAccount("login", "Игорь Входов");
  await page.goto("/workspaces");
  await expect(page).toHaveURL(/\/login\?next=%2Fworkspaces$/);
  await login(page, user.email, "wrong-password-1");
  await expect(page.getByText("Неверный email или пароль.")).toBeVisible();
  await login(page, user.email, E2E_PASSWORD);
  await expect(page).toHaveURL(/\/workspaces$/);
  await expect(page.getByText("У вас пока нет пространств")).toBeVisible();
});

test("до загрузки скриптов форма не отправляет пароль в адрес", async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/.*\.js/, async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("/login", { waitUntil: "commit" });
  await page.getByLabel("Email").fill("someone@teamspace.local");
  await page.getByLabel("Пароль").fill("secret-value-1");
  await expect(page.getByRole("button", { name: "Войти" })).toBeDisabled();
  await page.getByLabel("Пароль").press("Enter");
  expect(page.url()).not.toContain("secret-value-1");
  release();
  await expect(page.getByRole("button", { name: "Войти" })).toBeEnabled();
  await expect(page.getByLabel("Email")).toHaveValue("someone@teamspace.local");
});

test("внешний адрес после входа отбрасывается", async ({ page }) => {
  const user = await createAccount("redirect", "Рина Ссылкина");
  await page.goto(`/login?next=${encodeURIComponent("/\t/example.com")}`);
  await login(page, user.email, E2E_PASSWORD);
  await expect(page).toHaveURL(/localhost:\d+\/workspaces$/);
});

test("A01: регистрация, подтверждение, выход и восстановление пароля", async ({ page }) => {
  const email = uniqueEmail("a01");
  const oldPassword = "first-password-1";
  const newPassword = "second-password-2";

  await page.goto("/register");
  await page.getByLabel("Имя").fill("Анна Первая");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(oldPassword);
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(page.getByText(`Мы отправили письмо на ${email}`)).toBeVisible();
  await expect(page.getByRole("button", { name: /Отправить ещё раз через/ })).toBeDisabled();

  const confirmation = await mailLink(email);
  await page.goto(confirmation);
  await expect(page.getByRole("heading", { name: "Знакомство" })).toBeVisible();
  await expect(page.getByLabel("Ваше имя")).toHaveValue("Анна Первая");
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(page.getByRole("heading", { name: "Пространства", exact: true })).toBeVisible();

  await page.getByLabel("Название").fill("Студия Анны");
  const slug = `anna-${email.slice(4, 12)}`;
  await page.getByLabel("Адрес").fill(slug);
  await page.getByRole("button", { name: "Создать пространство" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/today$`));

  await page.getByRole("button", { name: "Меню профиля" }).click();
  await page.getByRole("menuitem", { name: "Выйти из аккаунта" }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.goto("/reset-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Отправить ссылку" }).click();
  await expect(page.getByText("Если такой адрес зарегистрирован")).toBeVisible();
  const recovery = await mailLink(email, [confirmation]);
  await page.goto(recovery);
  await page.getByLabel("Новый пароль").fill(newPassword);
  await page.getByRole("button", { name: "Сохранить пароль" }).click();
  await expect(page).toHaveURL(/\/workspaces$/);

  expect(await passwordToken(email, oldPassword)).toBeNull();
  expect(await passwordToken(email, newPassword)).not.toBeNull();

  // Повторное использование ссылки не открывает смену пароля.
  await page.context().clearCookies();
  await page.goto(recovery);
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/reset-password/new");
  await expect(page.getByText("Ссылка устарела или уже использована")).toBeVisible();
});
