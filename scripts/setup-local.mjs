#!/usr/bin/env node
/**
 * Подготовка локальной среды TeamSpace (раздел 10.1 ТЗ):
 * проверяет Docker, запускает локальную Supabase и создаёт apps/web/.env.local.
 * Существующий .env.local не перезаписывается.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = resolve(root, "apps/web/.env.local");

/** Запускает pnpm без оболочки: через его JS-точку входа, если она известна. */
function pnpmCommand(args) {
  const entry = process.env.npm_execpath;
  if (entry && entry.endsWith(".cjs"))
    return { command: process.execPath, args: [entry, ...args], shell: false };
  return {
    command: process.platform === "win32" ? "pnpm.cmd" : "pnpm",
    args,
    shell: process.platform === "win32",
  };
}

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function step(message) {
  console.log(`\n→ ${message}`);
}

step("Проверяем Docker Desktop");
const docker = spawnSync("docker", ["info", "--format", "{{.ServerVersion}}"], {
  encoding: "utf8",
});
if (docker.status !== 0) {
  fail("Docker не отвечает. Запустите Docker Desktop и повторите команду.");
}
console.log(`  Docker ${docker.stdout.trim()} доступен`);

step("Запускаем локальную Supabase (первый запуск загрузит образы)");
const startCmd = pnpmCommand(["exec", "supabase", "start"]);
const start = spawnSync(startCmd.command, startCmd.args, {
  cwd: root,
  stdio: "inherit",
  shell: startCmd.shell,
});
if (start.status !== 0) {
  fail(
    "Не удалось запустить Supabase. Проверьте журнал выше и выполните «pnpm stop:local», если стек частично поднят.",
  );
}

// После перезапуска Docker обработчик файлов сам не поднимается, а «supabase start» его пропускает.
const config = readFileSync(resolve(root, "supabase/config.jsonc"), "utf8");
const projectId = /"project_id":\s*"([^"]+)"/.exec(config)[1];
const stopped = spawnSync(
  "docker",
  [
    ...["ps", "-a", "--format", "{{.Names}}", "--filter", "status=exited"],
    ...["--filter", `label=com.supabase.cli.project=${projectId}`],
  ],
  { encoding: "utf8" },
);
const names = (stopped.stdout ?? "").split(/\r?\n/).filter(Boolean);
if (names.length > 0) {
  step(`Запускаем остановленные службы: ${names.join(", ")}`);
  const restarted = spawnSync("docker", ["start", ...names], { stdio: "inherit" });
  if (restarted.status !== 0) {
    fail("Службы не запустились. Выполните «pnpm stop:local», затем «pnpm setup:local».");
  }
}

step("Применяем недостающие миграции (данные сохраняются)");
const migrateCmd = pnpmCommand(["exec", "supabase", "migration", "up"]);
const migrate = spawnSync(migrateCmd.command, migrateCmd.args, {
  cwd: root,
  stdio: "inherit",
  shell: migrateCmd.shell,
});
if (migrate.status !== 0) fail("Миграции не применены. Проверьте журнал выше.");

step("Читаем параметры локального стека");
const statusCmd = pnpmCommand(["exec", "supabase", "status", "-o", "env"]);
const raw = execFileSync(statusCmd.command, statusCmd.args, {
  cwd: root,
  encoding: "utf8",
  shell: statusCmd.shell,
});
const values = Object.fromEntries(
  raw
    .split(/\r?\n/)
    .map((line) => line.match(/^([A-Z0-9_]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((match) => [match[1], match[2]]),
);

if (existsSync(envPath)) {
  console.log("  apps/web/.env.local уже существует — оставляем как есть");
} else {
  const content = [
    "# Создано scripts/setup-local.mjs. Только локальные значения, не публиковать.",
    `NEXT_PUBLIC_SUPABASE_URL=${values.API_URL}`,
    `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${values.PUBLISHABLE_KEY ?? values.ANON_KEY}`,
    "NEXT_PUBLIC_SITE_URL=http://localhost:3000",
    "NEXT_PUBLIC_GUEST_ACCESS=true",
    "",
  ].join("\n");
  writeFileSync(envPath, content, { mode: 0o600 });
  console.log("  Создан apps/web/.env.local");
}

const env = readFileSync(envPath, "utf8");
if (!env.includes("NEXT_PUBLIC_SUPABASE_URL=")) {
  fail("В apps/web/.env.local нет NEXT_PUBLIC_SUPABASE_URL. Исправьте файл вручную.");
}

step("Настраиваем ежечасную уборку вложений");
// База обращается к обработчику изнутри сети Docker, ключ хранится в Vault.
const maintenance = await fetch(`${values.API_URL}/rest/v1/rpc/configure_maintenance`, {
  method: "POST",
  headers: {
    apikey: values.SERVICE_ROLE_KEY,
    authorization: `Bearer ${values.SERVICE_ROLE_KEY}`,
    "content-type": "application/json",
  },
  body: JSON.stringify({
    p_url: "http://api.supabase.internal:8000/functions/v1/attachments/cleanup",
    p_key: values.SERVICE_ROLE_KEY,
  }),
});
if (!maintenance.ok) {
  fail("Уборка не настроена. Примените миграции («pnpm exec supabase db reset») и повторите.");
}

step("Проверяем обработчик файлов");
// Без ключа рабочий обработчик отвечает отказом 4xx, остановленный даёт 5xx от шлюза.
let filesReady = false;
for (let attempt = 0; attempt < 30 && !filesReady; attempt += 1) {
  if (attempt > 0) await new Promise((done) => setTimeout(done, 1000));
  filesReady = await fetch(`${values.API_URL}/functions/v1/attachments/cleanup`, {
    signal: AbortSignal.timeout(5000),
  }).then(
    (response) => response.status < 500,
    () => false,
  );
}
if (!filesReady) {
  fail(
    "Обработчик файлов не отвечает, вложения не загрузятся. Выполните «pnpm stop:local», затем «pnpm setup:local».",
  );
}
console.log("  Обработчик файлов отвечает");

console.log(`
Готово.
  Приложение:  pnpm dev            → http://localhost:3000
  Studio:      ${values.STUDIO_URL ?? "http://127.0.0.1:64323"}
  Почта:       ${values.MAILPIT_URL ?? "http://127.0.0.1:64324"} (Mailpit)
  Остановка:   pnpm stop:local
`);
