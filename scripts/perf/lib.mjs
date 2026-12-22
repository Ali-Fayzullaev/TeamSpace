import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { arch, cpus, release, totalmem, type } from "node:os";
import { resolve } from "node:path";
import { root } from "../lib/local-stack.mjs";

/** Вымышленные учётные записи, существуют только в локальной базе. */
export const LOAD_PASSWORD = "load-local-password-123";
export const loadEmail = (workspace, n) => `load-${workspace}-${n}@teamspace.local`;
export const APP_URL = process.env.PERF_APP_URL ?? "http://localhost:3400";

export function percentile(values, share) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * share) - 1)];
}

export const summary = (values) => ({
  count: values.length,
  p50: Math.round(percentile(values, 0.5)),
  p95: Math.round(percentile(values, 0.95)),
  max: Math.round(Math.max(...values)),
});

export const environment = () => ({
  date: new Date().toISOString(),
  commit: execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim(),
  cpu: cpus()[0]?.model.trim(),
  threads: cpus().length,
  memoryGb: Math.round(totalmem() / 1024 ** 3),
  os: `${type()} ${release()} ${arch()}`,
  node: process.version,
});

/** Исходные замеры попадают в репозиторий: без адресов, ключей и имён. */
export function save(name, data) {
  const dir = resolve(root, "docs/perf");
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, `${name}.json`), `${JSON.stringify(data, null, 2)}\n`);
  console.log(`Сохранено: docs/perf/${name}.json`);
}
