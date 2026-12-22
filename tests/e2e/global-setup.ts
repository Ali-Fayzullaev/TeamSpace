import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

/**
 * Готовит локальные данные для e2e: владельца и пространство.
 * Работает только с локальным стеком Supabase (адрес и ключи берутся из `supabase status`).
 * Ключи не сохраняются в файлах репозитория.
 */

export const E2E_EMAIL = "e2e-owner@teamspace.local";
export const E2E_PASSWORD = "e2e-local-password-123";
export const E2E_WORKSPACE_SLUG = "e2e-studio";
export const E2E_WORKSPACE_NAME = "Студия E2E";
export const E2E_STORAGE_STATE = resolve("test-results/e2e/storage-state.json");

// Формат cookie из @supabase/ssr: base64-префикс и разбиение на части по 3180 символов.
const COOKIE_CHUNK_SIZE = 3180;

function sessionCookies(session: unknown, projectRef: string) {
  const name = `sb-${projectRef}-auth-token`;
  const value = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  const chunks = value.length <= COOKIE_CHUNK_SIZE ? [value] : [];
  if (chunks.length === 0) {
    for (let i = 0; i < value.length; i += COOKIE_CHUNK_SIZE) {
      chunks.push(value.slice(i, i + COOKIE_CHUNK_SIZE));
    }
  }
  const single = chunks.length === 1;
  return chunks.map((chunk, index) => ({
    name: single ? name : `${name}.${index}`,
    value: chunk,
    domain: "localhost",
    path: "/",
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: "Lax" as const,
  }));
}

type Status = { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };

export function readStatus(): Status {
  const raw = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
    encoding: "utf8",
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const values: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = /^([A-Z_]+)="?([^"]*)"?$/.exec(line.trim());
    if (match?.[1] && match[2] !== undefined) values[match[1]] = match[2];
  }
  const { API_URL, PUBLISHABLE_KEY, SECRET_KEY } = values;
  if (!API_URL || !PUBLISHABLE_KEY || !SECRET_KEY) {
    throw new Error("Локальный Supabase не запущен: выполните pnpm setup:local");
  }
  return { API_URL, PUBLISHABLE_KEY, SECRET_KEY };
}

export async function call(
  url: string,
  init: RequestInit & { json?: unknown },
): Promise<{ status: number; body: unknown }> {
  const { json, ...rest } = init;
  const response = await fetch(url, {
    ...rest,
    headers: { "content-type": "application/json", ...(rest.headers as Record<string, string>) },
    body: json === undefined ? rest.body : JSON.stringify(json),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

/** Первая запись после запуска контейнера Storage занимает до 5 секунд, следующие — десятки миллисекунд. */
async function warmUpStorage(env: Status) {
  const url = `${env.API_URL}/storage/v1/object/attachments/warm-up/${randomUUID()}`;
  const headers = { apikey: env.SECRET_KEY, authorization: `Bearer ${env.SECRET_KEY}` };
  const stored = await call(url, {
    method: "POST",
    headers: { ...headers, "content-type": "application/pdf" },
    body: "%PDF-1.7 %%EOF",
  });
  if (stored.status >= 400) throw new Error(`Storage не отвечает: ${stored.status}`);
  await fetch(url, { method: "DELETE", headers });
}

export default async function globalSetup() {
  const env = readStatus();
  await warmUpStorage(env);

  // Пользователь подтверждён сразу; повторный запуск не падает, если он уже есть.
  await call(`${env.API_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: env.SECRET_KEY, authorization: `Bearer ${env.SECRET_KEY}` },
    json: {
      email: E2E_EMAIL,
      password: E2E_PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: "Елена Тестова" },
    },
  });

  const session = await call(`${env.API_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: env.PUBLISHABLE_KEY },
    json: { email: E2E_EMAIL, password: E2E_PASSWORD },
  });
  const sessionBody = session.body as { access_token?: string };
  const accessToken = sessionBody.access_token;
  if (!accessToken) throw new Error("Не удалось войти тестовым пользователем");

  // Сессия передаётся тестам через cookie, чтобы не входить в каждом. Форму входа проверяет auth.spec.ts.
  const projectRef = new URL(env.API_URL).hostname.split(".")[0] ?? "127";
  mkdirSync(dirname(E2E_STORAGE_STATE), { recursive: true });
  writeFileSync(
    E2E_STORAGE_STATE,
    JSON.stringify({ cookies: sessionCookies(sessionBody, projectRef), origins: [] }),
  );

  // Пространство создаётся один раз; конфликт адреса означает, что оно уже есть.
  const created = await call(`${env.API_URL}/rest/v1/rpc/create_workspace`, {
    method: "POST",
    headers: { apikey: env.PUBLISHABLE_KEY, authorization: `Bearer ${accessToken}` },
    json: {
      p_name: E2E_WORKSPACE_NAME,
      p_slug: E2E_WORKSPACE_SLUG,
      p_timezone: "Europe/Moscow",
      p_command_key: randomUUID(),
    },
  });
  if (created.status >= 400 && !JSON.stringify(created.body).includes("CONFLICT")) {
    throw new Error(`Не удалось создать тестовое пространство: ${JSON.stringify(created.body)}`);
  }
}
