/**
 * Проверка файла по содержимому, без внешних библиотек и API среды: модуль проверяется в Vitest.
 * Заявленному браузером типу не доверяем: формат определяют сами байты (раздел 8.2 ТЗ).
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
export const MAX_PIXELS = 16_000_000;

export type FileMime = "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
export type FileCheck =
  | { ok: true; mime: FileMime }
  | { ok: false; code: "UNSUPPORTED_TYPE" | "TOO_LARGE"; detail: string };

const EXTENSIONS: Record<string, FileMime> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
};

type Size = { width: number; height: number };

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** PNG: сигнатура, контрольная сумма каждого блока, данные изображения и завершающий блок. */
function pngSize(bytes: Uint8Array): Size | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let size: Size | null = null;
  let hasData = false;
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) return null;
    const type = ascii(bytes, offset + 4, offset + 8);
    if (crc32(bytes.subarray(offset + 4, end - 4)) !== view.getUint32(end - 4)) return null;
    if (!size) {
      if (type !== "IHDR" || length !== 13) return null;
      size = { width: view.getUint32(offset + 8), height: view.getUint32(offset + 12) };
    }
    if (type === "IDAT") hasData = true;
    if (type === "IEND") return hasData && end === bytes.length ? size : null;
    offset = end;
  }
  return null;
}

/** JPEG: цепочка сегментов до данных, размер кадра и маркер конца. */
function jpegSize(bytes: Uint8Array): Size | null {
  let size: Size | null = null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    if (length < 2 || offset + 2 + length > bytes.length) return null;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      if (length < 8) return null;
      size = {
        height: ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0),
        width: ((bytes[offset + 7] ?? 0) << 8) | (bytes[offset + 8] ?? 0),
      };
    }
    offset += 2 + length;
    if (marker === 0xda) {
      for (let i = bytes.length - 2; i >= offset; i--) {
        if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) return size;
      }
      return null;
    }
  }
  return null;
}

/** WebP: длина контейнера и размер из первого блока. */
function webpSize(bytes: Uint8Array): Size | null {
  if (bytes.length < 30) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4, true) + 8 !== bytes.length) return null;
  const chunk = view.getUint32(16, true);
  if (20 + chunk > bytes.length) return null;
  const u24 = (at: number) => view.getUint16(at, true) | ((bytes[at + 2] ?? 0) << 16);
  switch (ascii(bytes, 12, 16)) {
    case "VP8X":
      return { width: u24(24) + 1, height: u24(27) + 1 };
    case "VP8L": {
      if (bytes[20] !== 0x2f) return null;
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case "VP8 ":
      if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    default:
      return null;
  }
}

function detect(bytes: Uint8Array): FileMime | null {
  if (bytes.length >= 8 && ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  if (ascii(bytes, 0, 5) === "%PDF-") return "application/pdf";
  return null;
}

export function checkFile(name: string, bytes: Uint8Array): FileCheck {
  if (bytes.length > MAX_FILE_BYTES) return { ok: false, code: "TOO_LARGE", detail: "file_size" };
  const expected = EXTENSIONS[name.split(".").pop()?.toLowerCase() ?? ""];
  const mime = detect(bytes);
  if (!expected || !mime) return { ok: false, code: "UNSUPPORTED_TYPE", detail: "file_type" };
  if (expected !== mime) return { ok: false, code: "UNSUPPORTED_TYPE", detail: "file_mismatch" };

  if (mime === "application/pdf") {
    const tail = ascii(bytes, Math.max(0, bytes.length - 1024), bytes.length);
    return tail.includes("%%EOF")
      ? { ok: true, mime }
      : { ok: false, code: "UNSUPPORTED_TYPE", detail: "file_damaged" };
  }
  const size =
    mime === "image/png"
      ? pngSize(bytes)
      : mime === "image/jpeg"
        ? jpegSize(bytes)
        : webpSize(bytes);
  if (!size || size.width < 1 || size.height < 1) {
    return { ok: false, code: "UNSUPPORTED_TYPE", detail: "file_damaged" };
  }
  if (size.width * size.height > MAX_PIXELS) {
    return { ok: false, code: "TOO_LARGE", detail: "file_pixels" };
  }
  return { ok: true, mime };
}

/** Имя нужно только для показа: убираем путь и управляющие символы. */
export function cleanFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  // Управляющие символы и знаки смены направления текста позволяют подделать расширение.
  const safe = base.replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
  if (safe.length <= 200) return safe;
  const dot = safe.lastIndexOf(".");
  const extension = dot > 0 ? safe.slice(dot).slice(0, 10) : "";
  return safe.slice(0, 200 - extension.length) + extension;
}
