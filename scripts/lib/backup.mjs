/**
 * Резервная копия TeamSpace: данные базы и файлы Storage.
 * Схема в копию не входит, её создают миграции из репозитория. Поэтому копию прежней версии
 * можно восстановить и в более новую схему.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { sql } from "./local-stack.mjs";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const serviceHeaders = (stack) => ({
  apikey: stack.SECRET_KEY,
  authorization: `Bearer ${stack.SECRET_KEY}`,
});
const objectUrl = (stack, { bucket, name }) =>
  `${stack.API_URL}/storage/v1/object/${bucket}/${name.split("/").map(encodeURIComponent).join("/")}`;

/** Пользователи без активных входов: после восстановления все входят заново. */
const AUTH_TABLES = ["auth.users", "auth.identities"];
/** Время последних запусков фоновых задач принадлежит среде, а не данным. */
const SKIPPED = ["private.job_runs"];

export function tableCounts(stack) {
  const names = sql(
    `select schemaname || '.' || tablename from pg_tables
     where schemaname in ('public', 'private') order by 1`,
    stack,
  )
    .split("\n")
    .filter((name) => !SKIPPED.includes(name))
    .concat(AUTH_TABLES);
  const rows = sql(
    names.map((name) => `select '${name}', count(*) from ${name}`).join(" union all "),
    stack,
  );
  return Object.fromEntries(
    rows.split("\n").map((row) => [row.split("|")[0], Number(row.split("|")[1])]),
  );
}

export async function createBackup(stack, dir) {
  if (existsSync(dir)) throw new Error(`Папка уже существует: ${dir}`);
  mkdirSync(dir, { recursive: true });

  const file = openSync(resolve(dir, "data.sql"), "w");
  const dump = spawnSync(
    "docker",
    [
      ...["exec", stack.container, "pg_dump", "-U", "postgres", "-d", "postgres", "--data-only"],
      ...["--schema=public", "--schema=private"],
      ...SKIPPED.map((name) => `--exclude-table=${name}`),
    ],
    { stdio: ["ignore", file, "pipe"], encoding: "utf8" },
  );
  // Фильтр по таблицам в pg_dump отменяет фильтр по схемам, поэтому пользователи — отдельно.
  const users = spawnSync(
    "docker",
    [
      ...["exec", stack.container, "pg_dump", "-U", "postgres", "-d", "postgres", "--data-only"],
      ...AUTH_TABLES.map((name) => `--table=${name}`),
    ],
    { stdio: ["ignore", file, "pipe"], encoding: "utf8" },
  );
  closeSync(file);
  for (const part of [dump, users]) {
    if (part.status !== 0) throw new Error(part.stderr || "pg_dump не выполнен");
  }

  const objects = JSON.parse(
    sql(
      `select coalesce(json_agg(json_build_object(
         'bucket', bucket_id, 'name', name, 'mime', metadata->>'mimetype') order by bucket_id, name), '[]')
       from storage.objects`,
      stack,
    ),
  );
  for (const object of objects) {
    const response = await fetch(objectUrl(stack, object), { headers: serviceHeaders(stack) });
    if (!response.ok) throw new Error(`Файл не прочитан (${response.status}): ${object.name}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const path = resolve(dir, "files", object.bucket, object.name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
    Object.assign(object, { size: bytes.length, sha256: sha256(bytes) });
  }
  const manifest = {
    createdAt: new Date().toISOString(),
    schemaVersion: sql("select max(version) from supabase_migrations.schema_migrations", stack),
    dataSha256: sha256(readFileSync(resolve(dir, "data.sql"))),
    tables: tableCounts(stack),
    objects,
  };
  writeFileSync(resolve(dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return { ...manifest, dataBytes: statSync(resolve(dir, "data.sql")).size };
}

/** Восстанавливает копию в пустую среду с применёнными миграциями. Непустую не трогает. */
export async function restoreBackup(stack, dir) {
  const manifest = JSON.parse(readFileSync(resolve(dir, "manifest.json"), "utf8"));
  const data = readFileSync(resolve(dir, "data.sql"), "utf8");
  if (sha256(data) !== manifest.dataSha256) throw new Error("Файл data.sql повреждён.");
  const version = sql("select max(version) from supabase_migrations.schema_migrations", stack);
  if (version < manifest.schemaVersion) {
    throw new Error(`Схема ${version} старше копии ${manifest.schemaVersion}. Примените миграции.`);
  }
  const existing = Object.entries(tableCounts(stack)).filter(([, count]) => count > 0);
  if (existing.length > 0) {
    throw new Error(
      `Среда не пустая (${existing.map(([name]) => name).join(", ")}). Восстановление отменено.`,
    );
  }

  // Триггеры выключены: они уже отработали, когда записи создавались.
  const statements = data.replace(/^\\(un)?restrict .*$/gm, "");
  sql(`set session_replication_role = replica;\n${statements}\nreset all;`, stack);

  for (const object of manifest.objects) {
    const bytes = readFileSync(resolve(dir, "files", object.bucket, object.name));
    if (sha256(bytes) !== object.sha256) throw new Error(`Файл повреждён: ${object.name}`);
    const response = await fetch(objectUrl(stack, object), {
      method: "POST",
      headers: { ...serviceHeaders(stack), "content-type": object.mime },
      body: bytes,
    });
    if (!response.ok) throw new Error(`Файл не записан (${response.status}): ${object.name}`);
  }

  const counts = tableCounts(stack);
  const different = Object.entries(manifest.tables).filter(([name, n]) => counts[name] !== n);
  if (different.length > 0) {
    throw new Error(`Число записей не совпало: ${different.map(([name]) => name).join(", ")}`);
  }
  return manifest;
}
