/** Доступ скриптов к локальной Supabase TeamSpace. С облаком эти скрипты не работают намеренно. */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CLI = resolve(root, "node_modules/supabase/dist/supabase.js");

export function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

/** Команда Supabase CLI для стека из workdir: рабочего или отдельного проверочного. */
export function supabase(args, { workdir = root, quiet = false, allowFail = false } = {}) {
  const result = spawnSync(process.execPath, [CLI, ...args, "--workdir", workdir], {
    cwd: workdir,
    encoding: "utf8",
    stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0 && !allowFail) {
    throw new Error(`supabase ${args.join(" ")}: ${result.stderr || `код ${result.status}`}`);
  }
  return result.stdout ?? "";
}

const containerOf = (workdir) => {
  const config = readFileSync(resolve(workdir, "supabase/config.jsonc"), "utf8");
  return `supabase_db_${/"project_id":\s*"([^"]+)"/.exec(config)[1]}`;
};

export function readStack(workdir = root) {
  let raw;
  try {
    raw = supabase(["status", "-o", "env"], { workdir, quiet: true });
  } catch {
    fail("Локальная Supabase не запущена. Выполните «pnpm setup:local».");
  }
  const values = Object.fromEntries(
    raw
      .split(/\r?\n/)
      .map((line) => line.trim().match(/^([A-Z0-9_]+)="?(.*?)"?$/))
      .filter(Boolean)
      .map((match) => [match[1], match[2]]),
  );
  const { API_URL, PUBLISHABLE_KEY, SECRET_KEY } = values;
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(API_URL ?? "")) {
    fail("Скрипт работает только с локальной Supabase.");
  }
  return { API_URL, PUBLISHABLE_KEY, SECRET_KEY, container: containerOf(workdir) };
}

/** Выполняет SQL в контейнере базы, обычно одной транзакцией. По умолчанию — в рабочем стеке. */
export function sql(query, { container = "supabase_db_teamspace", transaction = true } = {}) {
  const result = spawnSync(
    "docker",
    ["exec", "-i", container, "psql", "-U", "postgres", "-d", "postgres"].concat([
      "-v",
      "ON_ERROR_STOP=1",
      "-qAt",
      ...(transaction ? ["-1"] : []),
    ]),
    { input: query, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  );
  if (result.status !== 0) throw new Error(result.stderr || "psql не выполнен");
  return result.stdout.trim();
}

export async function request(url, { json, ...init } = {}) {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
    body: json === undefined ? init.body : JSON.stringify(json),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

/** Пользователь с подтверждённым адресом. Существующий возвращается без изменений. */
export async function ensureUser(stack, { email, password, name }) {
  const found = sql(`select id from auth.users where email = '${email}'`, stack);
  if (found) return found;
  const headers = { apikey: stack.SECRET_KEY, authorization: `Bearer ${stack.SECRET_KEY}` };
  const created = await request(`${stack.API_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    json: { email, password, email_confirm: true, user_metadata: { display_name: name } },
  });
  if (created.status >= 400) throw new Error(`Не удалось создать пользователя: ${created.status}`);
  return created.body.id;
}

export async function signIn(stack, email, password) {
  const session = await request(`${stack.API_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: stack.PUBLISHABLE_KEY },
    json: { email, password },
  });
  if (session.status >= 400) throw new Error(`Вход не выполнен: ${session.status}`);
  return session.body;
}

/** Вызов API под сессией пользователя: права проверяет та же RLS, что и в браузере. */
export function apiFor(stack, token) {
  const headers = { apikey: stack.PUBLISHABLE_KEY, authorization: `Bearer ${token}` };
  return {
    get: (path) => request(`${stack.API_URL}/rest/v1/${path}`, { headers }),
    async rpc(name, json) {
      const result = await request(`${stack.API_URL}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers,
        json,
      });
      if (result.status >= 400) throw new Error(`${name}: ${JSON.stringify(result.body)}`);
      return result.body;
    },
  };
}
