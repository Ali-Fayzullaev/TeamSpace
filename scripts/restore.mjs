#!/usr/bin/env node
/**
 * Восстановление копии в пустую локальную среду с применёнными миграциями.
 *   pnpm restore <папка копии>              → рабочая среда, только если она пустая
 *   pnpm restore <папка копии> --isolated   → отдельная среда рядом с рабочей, для проверки копии
 * Среда с данными не перезаписывается: скрипт остановится до первой записи.
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { restoreBackup } from "./lib/backup.mjs";
import { isolatedStack } from "./lib/isolated-stack.mjs";
import { fail, readStack } from "./lib/local-stack.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { isolated: { type: "boolean" }, remove: { type: "boolean" } },
});
const isolated = isolatedStack("copy");
if (values.remove) {
  isolated.destroy();
  console.log("Отдельная среда удалена.");
  process.exit(0);
}
if (!positionals[0]) fail("Укажите папку копии: pnpm restore backups/<дата-время>");
try {
  const stack = values.isolated ? isolated.start() : readStack();
  const copy = await restoreBackup(stack, resolve(positionals[0]));
  console.log(`Восстановлено в ${stack.API_URL}: копия от ${copy.createdAt}.`);
  console.log(`Число записей совпало, файлов: ${copy.objects.length}.`);
  if (values.isolated) console.log("Удалить отдельную среду: pnpm restore --remove");
} catch (error) {
  if (values.isolated) isolated.destroy();
  fail(error.message);
}
