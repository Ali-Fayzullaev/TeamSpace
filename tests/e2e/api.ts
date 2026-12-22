import { randomUUID } from "node:crypto";
import { E2E_PASSWORD, call, readStatus } from "./global-setup";

/** Помощники для локальной Supabase: отдельные пользователи и вызовы API под их сессиями. */

const env = readStatus();
const MAILPIT = "http://127.0.0.1:64324";

export type Account = { email: string; id: string; token: string };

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
