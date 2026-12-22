#!/usr/bin/env node
/** Останавливает локальную Supabase без удаления данных (раздел 10.1 ТЗ). */
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const entry = process.env.npm_execpath;
const useEntry = Boolean(entry && entry.endsWith(".cjs"));
const isWindows = process.platform === "win32";
const result = spawnSync(
  useEntry ? process.execPath : isWindows ? "pnpm.cmd" : "pnpm",
  useEntry ? [entry, "exec", "supabase", "stop"] : ["exec", "supabase", "stop"],
  { cwd: root, stdio: "inherit", shell: !useEntry && isWindows },
);
process.exit(result.status ?? 1);
