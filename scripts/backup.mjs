#!/usr/bin/env node
/**
 * Копия данных и файлов рабочей локальной среды.
 *   pnpm backup                 → backups/<дата-время>
 *   pnpm backup --out <папка>
 * В копии лежат адреса и хеши паролей: папка backups не попадает в Git, не публикуйте её.
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { createBackup } from "./lib/backup.mjs";
import { fail, readStack, root } from "./lib/local-stack.mjs";

const { values } = parseArgs({ options: { out: { type: "string" } } });
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
const dir = resolve(root, values.out ?? `backups/${stamp}`);
try {
  const copy = await createBackup(readStack(), dir);
  const records = Object.values(copy.tables).reduce((sum, count) => sum + count, 0);
  console.log(`Копия готова: ${dir}`);
  console.log(`Записей: ${records}, файлов: ${copy.objects.length}, схема ${copy.schemaVersion}`);
} catch (error) {
  fail(error.message);
}
