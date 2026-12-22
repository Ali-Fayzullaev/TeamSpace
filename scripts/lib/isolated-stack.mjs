/** Отдельная локальная Supabase со своими контейнерами, портами и томами. Рабочую не трогает. */
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { readStack, root, supabase } from "./local-stack.mjs";

/** Для проверок достаточно базы, входа, API, файлов и обработчика вложений. */
const UNUSED = "studio,postgres-meta,logflare,vector,imgproxy,mailpit,realtime,supavisor";

export function isolatedStack(name, { portBase = 57300, exclude = UNUSED } = {}) {
  if (!/^[a-z]+$/.test(name)) throw new Error("Имя среды: только строчные латинские буквы");
  const project = `teamspace_${name}`;
  const workdir = resolve(root, "tmp/stacks", name);
  const source = resolve(root, "supabase");
  const target = resolve(workdir, "supabase");
  const migrations = readdirSync(resolve(source, "migrations")).sort();

  const copyMigrations = (until) => {
    rmSync(resolve(target, "migrations"), { recursive: true, force: true });
    mkdirSync(resolve(target, "migrations"), { recursive: true });
    for (const file of migrations.filter((item) => !until || item.slice(0, 14) <= until)) {
      cpSync(resolve(source, "migrations", file), resolve(target, "migrations", file));
    }
  };
  const destroy = () => {
    supabase(["stop", "--project-id", project, "--no-backup"], { quiet: true, allowFail: true });
    rmSync(workdir, { recursive: true, force: true });
  };

  return {
    project,
    workdir,
    migrations,
    /** Чистая среда со схемой до указанной версии включительно (или целиком). */
    start({ until } = {}) {
      destroy();
      mkdirSync(target, { recursive: true });
      const config = readFileSync(resolve(source, "config.jsonc"), "utf8")
        .replace(/("project_id":\s*)"[^"]+"/, `$1"${project}"`)
        .replace(/\b643(\d\d)\b/g, (_, tail) => String(portBase + Number(tail)));
      writeFileSync(resolve(target, "config.jsonc"), config);
      cpSync(resolve(source, "functions"), resolve(target, "functions"), { recursive: true });
      cpSync(resolve(source, "tests"), resolve(target, "tests"), { recursive: true });
      copyMigrations(until);
      supabase(["start", "--exclude", exclude], { workdir, quiet: true });
      return readStack(workdir);
    },
    /** Обновляет схему работающей среды до последней версии, как при выпуске. */
    upgrade() {
      copyMigrations();
      supabase(["migration", "up"], { workdir, quiet: true });
    },
    test: () =>
      supabase(["test", "db", resolve(target, "tests/database")], { workdir, quiet: true }),
    destroy,
  };
}
