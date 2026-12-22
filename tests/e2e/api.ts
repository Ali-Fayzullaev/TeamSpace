import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { E2E_PASSWORD, call, readStatus } from "./global-setup";

/** Помощники для локальной Supabase: отдельные пользователи и вызовы API под их сессиями. */

const env = readStatus();
const MAILPIT = "http://127.0.0.1:64324";

export type Account = { email: string; id: string; token: string };

export const apiUrl = (path: string) => env.API_URL + path;

export function uniqueEmail(prefix: string) {
  return `${prefix}-${randomUUID().slice(0, 8)}@teamspace.local`;
}

export async function createAccount(prefix: string, name: string): Promise<Account> {
  const email = uniqueEmail(prefix);
  const created = await call(`${env.API_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: env.SECRET_KEY, authorization: `Bearer ${env.SECRET_KEY}` },
    json: {
      email,
      password: E2E_PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: name },
    },
  });
  if (created.status >= 400) throw new Error(`createAccount: ${created.status}`);
  const token = await passwordToken(email, E2E_PASSWORD);
  if (!token) throw new Error("createAccount: нет сессии");
  return { email, id: (created.body as { id: string }).id, token };
}

export async function passwordToken(email: string, password: string): Promise<string | null> {
  const session = await call(`${env.API_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: env.PUBLISHABLE_KEY },
    json: { email, password },
  });
  return (session.body as { access_token?: string }).access_token ?? null;
}

export function rpc(account: Account, name: string, args: Record<string, unknown>) {
  return call(`${env.API_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: env.PUBLISHABLE_KEY, authorization: `Bearer ${account.token}` },
    json: args,
  });
}

export async function select<T>(account: Account, query: string): Promise<T[]> {
  const result = await call(`${env.API_URL}/rest/v1/${query}`, {
    headers: { apikey: env.PUBLISHABLE_KEY, authorization: `Bearer ${account.token}` },
  });
  return result.body as T[];
}

export async function createWorkspace(owner: Account, name: string) {
  const slug = `e2e-${randomUUID().slice(0, 12)}`;
  const result = await rpc(owner, "create_workspace", {
    p_name: name,
    p_slug: slug,
    p_timezone: "Europe/Moscow",
    p_command_key: randomUUID(),
  });
  if (result.status >= 400) throw new Error(`createWorkspace: ${JSON.stringify(result.body)}`);
  return { id: result.body as string, slug, name };
}

export async function createInvite(owner: Account, workspaceId: string, role = "member") {
  const result = await rpc(owner, "create_invite", { p_workspace: workspaceId, p_role: role });
  const row = (result.body as { invite_id: string; token: string }[])[0];
  if (!row) throw new Error(`createInvite: ${JSON.stringify(result.body)}`);
  return row;
}

/** Ссылка из последнего письма на адрес (локальный Mailpit). */
export async function mailLink(email: string, seen: string[] = []): Promise<string> {
  const query = encodeURIComponent(`to:"${email}"`);
  for (let attempt = 0; attempt < 40; attempt++) {
    const list = await call(`${MAILPIT}/api/v1/search?query=${query}`, {});
    const { messages } = list.body as { messages: { ID: string }[] };
    for (const message of messages) {
      const mail = await call(`${MAILPIT}/api/v1/message/${message.ID}`, {});
      const html = (mail.body as { HTML: string }).HTML;
      const link = /href="([^"]*\/auth\/v1\/verify[^"]*)"/
        .exec(html)?.[1]
        ?.replaceAll("&amp;", "&");
      if (link && !seen.includes(link)) return link;
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error("Письмо не пришло");
}

/** Вход через форму с переходом на нужный адрес. */
export async function openAs(page: Page, account: Account, path: string) {
  await page.goto(`/login?next=${encodeURIComponent(path)}`);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Пароль").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === path);
}

/** Запрос к локальной базе от имени администратора: только для того, что недоступно через API. */
export function sql(query: string): string {
  return execFileSync(
    "docker",
    ["exec", "supabase_db_teamspace", "psql", "-U", "postgres", "-d", "postgres", "-Atc", query],
    { encoding: "utf8" },
  ).trim();
}

export async function join(owner: Account, workspaceId: string, account: Account, role = "member") {
  const invite = await createInvite(owner, workspaceId, role);
  const accepted = await rpc(account, "accept_invite", { p_token: invite.token });
  if (accepted.status >= 400) throw new Error(`join: ${JSON.stringify(accepted.body)}`);
}

export async function callFunction(account: Account, path: string, json: unknown) {
  return call(`${env.API_URL}/functions/v1/attachments/${path}`, {
    method: "POST",
    headers: { apikey: env.PUBLISHABLE_KEY, authorization: `Bearer ${account.token}` },
    json,
  });
}

/** Настоящий PNG 64 × 64 одного цвета. */
export function png(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const header = Buffer.from([0, 0, 0, 64, 0, 0, 0, 64, 8, 2, 0, 0, 0]);
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.alloc(64 * (1 + 64 * 3), 0))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Подписка вне браузера: события таблицы, которые база отдаёт этому пользователю. */
export async function watchTable(account: Account, workspaceId: string, table: string) {
  const client = createClient(env.API_URL, env.PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await client.realtime.setAuth(account.token);
  const events: Record<string, unknown>[] = [];
  const channel = client.channel(`probe:${randomUUID()}`);
  await new Promise<void>((done, fail) => {
    const timer = setTimeout(() => fail(new Error("Подписка не готова")), 15_000);
    channel
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `workspace_id=eq.${workspaceId}` },
        (payload) => events.push(payload.new),
      )
      .on("system", {}, (payload: { extension?: string; status?: string }) => {
        if (payload.extension !== "postgres_changes" || payload.status !== "ok") return;
        clearTimeout(timer);
        done();
      })
      .subscribe();
  });
  return { events, close: () => client.removeChannel(channel) };
}
