/**
 * Обработчик вложений (раздел 8.2 ТЗ).
 *   POST /attachments/upload?channel=<id> (или task=, document=)  файл в теле, имя в x-file-name → { id, name, mime, size }
 *   POST /attachments/sign { id, download } → { path, expiresAt }, ссылка живёт 60 секунд
 *   POST /attachments/avatar[?remove=1]     изображение в теле → { path }, свой аватар до 2 МиБ
 *   POST /attachments/cleanup              уборка, только с ключом обслуживания
 * Сессию проверяем сами через Auth: права всегда берутся из базы, а не из запроса.
 */
import { MAX_AVATAR_BYTES, MAX_FILE_BYTES, checkFile, cleanFileName } from "../_shared/files.ts";

const API = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUCKET = "attachments";
const SIGN_SECONDS = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORIGINS = (
  Deno.env.get("TEAMSPACE_ALLOWED_ORIGINS") ??
  "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3400"
).split(",");

const STATUS: Record<string, number> = {
  INVALID_INPUT: 422,
  SESSION_EXPIRED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_LARGE: 413,
  UNSUPPORTED_TYPE: 415,
  RATE_LIMITED: 429,
  TEMPORARY_FAILURE: 503,
};

class AppFailure extends Error {
  constructor(
    readonly code: string,
    readonly detail: string | null = null,
  ) {
    super(code);
  }
}

const service = { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}` };

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const response = await fetch(`${API}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { ...service, "content-type": "application/json" },
    body: JSON.stringify(args),
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (response.ok) return body as T;
  if (body?.message in STATUS) throw new AppFailure(body.message, body.details ?? null);
  throw new AppFailure("TEMPORARY_FAILURE");
}

/** Гостю без регистрации файлы закрыты: отказываем до того, как файл попадёт в хранилище. */
async function currentUser(request: Request, write = false): Promise<string> {
  const authorization = request.headers.get("authorization");
  if (!authorization) throw new AppFailure("SESSION_EXPIRED");
  const response = await fetch(`${API}/auth/v1/user`, {
    headers: { apikey: SERVICE_KEY, authorization },
  });
  if (response.status >= 500) throw new AppFailure("TEMPORARY_FAILURE");
  const user = response.ok ? await response.json() : null;
  if (!user?.id) throw new AppFailure("SESSION_EXPIRED");
  if (write && user.is_anonymous) throw new AppFailure("FORBIDDEN", "guest");
  return user.id;
}

/** Читает тело, но не больше предела: заголовку с длиной не доверяем. */
async function readLimited(
  request: Request,
  limit = MAX_FILE_BYTES,
  detail = "file_size",
): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) {
    throw new AppFailure("TOO_LARGE", detail);
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  for await (const chunk of request.body ?? []) {
    total += chunk.length;
    if (total > limit) throw new AppFailure("TOO_LARGE", detail);
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

type Reserved = { upload_id: string; storage_path: string };

async function upload(request: Request, url: URL) {
  const user = await currentUser(request, true);
  const target = ["channel", "task", "document"].find((kind) => url.searchParams.has(kind));
  const targetId = target ? (url.searchParams.get(target) ?? "") : "";
  if (!target || !UUID.test(targetId)) throw new AppFailure("NOT_FOUND");
  let name = "";
  try {
    name = cleanFileName(decodeURIComponent(request.headers.get("x-file-name") ?? ""));
  } catch {
    // Повреждённое имя обрабатываем как пустое.
  }
  if (!name) throw new AppFailure("INVALID_INPUT", "file_name");

  const bytes = await readLimited(request);
  const check = checkFile(name, bytes);
  if (!check.ok) throw new AppFailure(check.code, check.detail);

  const file = { p_user: user, p_name: name, p_mime: check.mime, p_byte_size: bytes.length };
  const [reserved] = await (target === "channel"
    ? rpc<Reserved[]>("register_upload", { ...file, p_channel: targetId })
    : rpc<Reserved[]>("register_object_upload", {
        ...file,
        p_task: target === "task" ? targetId : null,
        p_document: target === "document" ? targetId : null,
      }));
  if (!reserved) throw new AppFailure("TEMPORARY_FAILURE");

  await putObject(BUCKET, reserved.storage_path, check.mime, bytes);
  await rpc("finish_upload", { p_upload: reserved.upload_id });
  return { id: reserved.upload_id, name, mime: check.mime, size: bytes.length };
}

async function putObject(
  bucket: string,
  path: string,
  mime: string,
  bytes: Uint8Array<ArrayBuffer>,
) {
  // Без x-upsert хранилище откажет в перезаписи.
  const stored = await fetch(`${API}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: { ...service, "content-type": mime },
    body: bytes,
  });
  await stored.body?.cancel();
  if (!stored.ok) throw new AppFailure("TEMPORARY_FAILURE");
}

async function avatar(request: Request, url: URL) {
  const user = await currentUser(request, true);
  if (url.searchParams.has("remove")) {
    await rpc("set_avatar", { p_user: user, p_path: null });
    return { path: null };
  }
  const bytes = await readLimited(request, MAX_AVATAR_BYTES, "avatar_size");
  let name = "";
  try {
    name = cleanFileName(decodeURIComponent(request.headers.get("x-file-name") ?? ""));
  } catch {
    // Повреждённое имя обрабатываем как пустое: проверка формата его отклонит.
  }
  const check = checkFile(name, bytes);
  if (!check.ok) throw new AppFailure(check.code, check.detail);
  if (check.mime === "application/pdf") throw new AppFailure("UNSUPPORTED_TYPE", "image_only");
  const path = `${user}/${crypto.randomUUID()}`;
  await putObject("avatars", path, check.mime, bytes);
  await rpc("set_avatar", { p_user: user, p_path: path });
  return { path };
}

async function sign(request: Request) {
  const user = await currentUser(request);
  const input = await request.json().catch(() => null);
  if (!UUID.test(input?.id ?? "")) throw new AppFailure("NOT_FOUND");
  const [file] = await rpc<{ storage_path: string; name: string; mime: string }[]>(
    "attachment_access",
    { p_user: user, p_attachment: input.id },
  );
  if (!file) throw new AppFailure("NOT_FOUND");

  const response = await fetch(`${API}/storage/v1/object/sign/${BUCKET}/${file.storage_path}`, {
    method: "POST",
    headers: { ...service, "content-type": "application/json" },
    body: JSON.stringify({ expiresIn: SIGN_SECONDS }),
  });
  if (!response.ok) throw new AppFailure("TEMPORARY_FAILURE");
  const { signedURL } = await response.json();
  // PDF всегда отдаётся как загрузка, а не открывается на домене хранилища.
  const download =
    file.mime === "application/pdf" || input.download === true
      ? `&download=${encodeURIComponent(file.name)}`
      : "";
  return {
    path: `/storage/v1${signedURL}${download}`,
    expiresAt: new Date(Date.now() + SIGN_SECONDS * 1000).toISOString(),
  };
}

function sameSecret(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) difference |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  return difference === 0;
}

async function cleanup(request: Request) {
  if (!sameSecret(request.headers.get("x-maintenance-key") ?? "", SERVICE_KEY)) {
    throw new AppFailure("NOT_FOUND");
  }
  const rows = await rpc<{ storage_path: string; bucket: string }[]>("take_storage_garbage", {
    p_limit: 100,
  });
  for (const bucket of new Set(rows.map((row) => row.bucket))) {
    const paths = rows.filter((row) => row.bucket === bucket).map((row) => row.storage_path);
    const response = await fetch(`${API}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: { ...service, "content-type": "application/json" },
      body: JSON.stringify({ prefixes: paths }),
    });
    await response.body?.cancel();
    // При сбое строки остаются в очереди, следующий запуск повторит удаление.
    if (!response.ok) throw new AppFailure("TEMPORARY_FAILURE");
    await rpc("confirm_storage_garbage", { p_paths: paths });
  }
  return { removed: rows.length };
}

Deno.serve(async (request) => {
  const started = Date.now();
  const requestId = crypto.randomUUID();
  const url = new URL(request.url);
  const action = url.pathname.split("/").filter(Boolean).pop() ?? "";
  const origin = request.headers.get("origin");
  const headers = new Headers({
    "content-type": "application/json",
    "cache-control": "no-store",
    "x-request-id": requestId,
    vary: "Origin",
  });
  if (origin && ORIGINS.includes(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-headers", "authorization, apikey, content-type, x-file-name");
    headers.set("access-control-allow-methods", "POST");
    headers.set("access-control-max-age", "3600");
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

  let code = "OK";
  try {
    if (origin && !ORIGINS.includes(origin)) throw new AppFailure("FORBIDDEN", "origin");
    if (request.method !== "POST") throw new AppFailure("NOT_FOUND");
    const result =
      action === "upload"
        ? await upload(request, url)
        : action === "sign"
          ? await sign(request)
          : action === "avatar"
            ? await avatar(request, url)
            : action === "cleanup"
              ? await cleanup(request)
              : null;
    if (!result) throw new AppFailure("NOT_FOUND");
    return new Response(JSON.stringify(result), { headers });
  } catch (error) {
    const failure = error instanceof AppFailure ? error : new AppFailure("TEMPORARY_FAILURE");
    code = failure.code;
    return new Response(JSON.stringify({ code: failure.code, detail: failure.detail }), {
      status: STATUS[failure.code] ?? 503,
      headers,
    });
  } finally {
    // Без имён файлов, адресов и подписанных ссылок (раздел 8.1 ТЗ).
    console.log(JSON.stringify({ requestId, action, code, ms: Date.now() - started }));
  }
});
