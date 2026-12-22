import { AVATAR_BYTES_MAX, describeAppError } from "@teamspace/contracts";
import { callAttachments } from "@/lib/chat/api";

export const AVATAR_ACCEPT = ".png,.jpg,.jpeg,.webp";

/** Фото проверяет и сохраняет обработчик. Возвращает текст ошибки либо null. */
export async function uploadAvatar(file: File): Promise<string | null> {
  if (file.size > AVATAR_BYTES_MAX) {
    return describeAppError({ code: "TOO_LARGE", detail: "avatar_size" });
  }
  const result = await callAttachments("avatar", {
    headers: {
      "content-type": "application/octet-stream",
      "x-file-name": encodeURIComponent(file.name),
    },
    body: file,
  });
  return "error" in result ? describeAppError(result.error) : null;
}

export async function removeAvatar(): Promise<string | null> {
  const result = await callAttachments("avatar?remove=1", {});
  return "error" in result ? describeAppError(result.error) : null;
}
