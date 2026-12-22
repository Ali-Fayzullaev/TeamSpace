import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createAccount, createInvite, createWorkspace, rpc, select } from "./api";
import { E2E_PASSWORD } from "./global-setup";

test.use({ storageState: { cookies: [], origins: [] } });

async function loginAt(page: Page, email: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
}

const code = (result: { body: unknown }) => (result.body as { message?: string }).message;

test("A02: одновременная отправка с одним ключом создаёт одно пространство", async () => {
  const owner = await createAccount("a02", "Олег Создатель");
  const args = {
    p_name: "Двойной клик",
    p_slug: `a02-${randomUUID().slice(0, 12)}`,
    p_timezone: "Europe/Moscow",
    p_command_key: randomUUID(),
  };
  const [first, second] = await Promise.all([
    rpc(owner, "create_workspace", args),
    rpc(owner, "create_workspace", args),
  ]);
  expect(first.status).toBe(200);
  expect(second.body).toBe(first.body);
  const id = String(first.body);
  expect(await select(owner, `workspaces?select=id&slug=eq.${args.p_slug}`)).toHaveLength(1);
  expect(
    await select(owner, `workspace_members?select=user_id&workspace_id=eq.${id}&role=eq.owner`),
  ).toHaveLength(1);
  expect(
    await select(owner, `channels?select=id&workspace_id=eq.${id}&kind=eq.general`),
  ).toHaveLength(1);
});

test("A03: одно приглашение одновременно принимает только один", async () => {
  const owner = await createAccount("a03-owner", "Ольга Владелец");
  const [left, right] = await Promise.all([
    createAccount("a03-l", "Лев Левый"),
    createAccount("a03-r", "Рита Правая"),
  ]);
  const workspace = await createWorkspace(owner, "Одно место");
  const invite = await createInvite(owner, workspace.id);
  const results = await Promise.all([
    rpc(left, "accept_invite", { p_token: invite.token }),
    rpc(right, "accept_invite", { p_token: invite.token }),
  ]);
  expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  expect(results.filter((r) => code(r) === "INVITE_INVALID")).toHaveLength(1);

  const revoked = await createInvite(owner, workspace.id);
  await rpc(owner, "revoke_invite", { p_invite: revoked.invite_id });
  const outsider = results[0]?.status === 200 ? right : left;
  expect(code(await rpc(outsider, "accept_invite", { p_token: revoked.token }))).toBe(
    "INVITE_INVALID",
  );
});

test("посторонний не выпускает приглашение по известному id", async () => {
  const owner = await createAccount("sec-owner", "Семён Владелец");
  const outsider = await createAccount("sec-out", "Чужой Человек");
  const workspace = await createWorkspace(owner, "Закрытая команда");
  const created = await rpc(outsider, "create_invite", {
    p_workspace: workspace.id,
    p_role: "member",
  });
  expect(code(created)).toBe("NOT_FOUND");
  expect(code(await rpc(outsider, "list_invites", { p_workspace: workspace.id }))).toBe(
    "NOT_FOUND",
  );
});

test("гость входит по приглашению, токен не остаётся в адресе", async ({ page }) => {
  const owner = await createAccount("inv-owner", "Вера Владелец");
  const guest = await createAccount("inv-guest", "Глеб Гость");
  const workspace = await createWorkspace(owner, "Команда Веры");
  const invite = await createInvite(owner, workspace.id, "viewer");

  await page.goto(`/invite/${invite.token}`);
  await expect(page).toHaveURL(/\/login\?next=%2Finvite$/);
  expect(page.url()).not.toContain(invite.token);
  await loginAt(page, guest.email);

  await expect(page).toHaveURL(/\/invite$/);
  await expect(page.getByText("Команда Веры")).toBeVisible();
  await expect(page.getByText("Наблюдатель")).toBeVisible();
  await page.getByRole("button", { name: "Вступить в пространство" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${workspace.slug}/today$`));

  // Повторное открытие действующим участником показывает переход, а не ошибку.
  await page.goto(`/invite/${invite.token}`);
  await expect(page.getByRole("heading", { name: "Вы уже в пространстве" })).toBeVisible();
  await page.getByRole("link", { name: "Перейти в «Команда Веры»" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${workspace.slug}/today$`));
});

test("A06: владелец архивирует, восстанавливает и передаёт владение", async ({ page }) => {
  const owner = await createAccount("a06-owner", "Павел Прежний");
  const heir = await createAccount("a06-heir", "Нина Новая");
  const workspace = await createWorkspace(owner, "Передача прав");
  const invite = await createInvite(owner, workspace.id);
  await rpc(heir, "accept_invite", { p_token: invite.token });
  await rpc(owner, "change_member_role", {
    p_workspace: workspace.id,
    p_user: heir.id,
    p_role: "admin",
  });
  const selfPromotion = await rpc(heir, "change_member_role", {
    p_workspace: workspace.id,
    p_user: heir.id,
    p_role: "owner",
  });
  expect(code(selfPromotion)).toBe("FORBIDDEN");

  await page.goto(
    `/login?next=${encodeURIComponent(`/w/${workspace.slug}/settings?tab=workspace`)}`,
  );
  await loginAt(page, owner.email);
  await page.getByRole("button", { name: "Архивировать пространство" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Архивировать" }).click();
  await expect(page.getByText("Пространство в архиве", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Восстановить из архива" }).click();
  await expect(page.getByText("Пространство восстановлено", { exact: true })).toBeVisible();

  await page.getByLabel("Новый владелец").selectOption(heir.id);
  await page.getByRole("button", { name: "Передать владение" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Передать" }).click();
  await expect(page.getByText("Владение передано")).toBeVisible();

  const members = await select<{ user_id: string; role: string }>(
    heir,
    `workspace_members?select=user_id,role&workspace_id=eq.${workspace.id}`,
  );
  expect(members.filter((m) => m.role === "owner").map((m) => m.user_id)).toEqual([heir.id]);
  expect(members.find((m) => m.user_id === owner.id)?.role).toBe("admin");
});
