import { crc32, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  MAX_FILE_BYTES,
  checkFile,
  cleanFileName,
} from "../../../../../supabase/functions/_shared/files";

function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

function png(width: number, height: number): Uint8Array {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(Buffer.alloc(16))),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

const jpeg = (width: number, height: number, end = [0xff, 0xd9]) =>
  Uint8Array.from([
    ...[0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255],
    ...[1, 1, 0x11, 0, 0xff, 0xda, 0, 2, 1, 2, 3, ...end],
  ]);

function webp(width: number, height: number): Uint8Array {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "latin1");
  bytes.writeUInt32LE(22, 4);
  bytes.write("WEBPVP8X", 8, "latin1");
  bytes.writeUInt32LE(10, 16);
  bytes.writeUIntLE(width - 1, 24, 3);
  bytes.writeUIntLE(height - 1, 27, 3);
  return new Uint8Array(bytes);
}

const text = (value: string) => new Uint8Array(Buffer.from(value, "latin1"));

describe("checkFile", () => {
  it("принимает настоящие файлы", () => {
    expect(checkFile("a.PNG", png(4, 4))).toEqual({ ok: true, mime: "image/png" });
    expect(checkFile("a.jpg", jpeg(10, 20))).toEqual({ ok: true, mime: "image/jpeg" });
    expect(checkFile("a.webp", webp(10, 20))).toEqual({ ok: true, mime: "image/webp" });
    expect(checkFile("a.pdf", text("%PDF-1.7\n1 0 obj\n%%EOF\n"))).toEqual({
      ok: true,
      mime: "application/pdf",
    });
  });

  it("отклоняет подделки и чужие форматы", () => {
    const code = (name: string, bytes: Uint8Array) => {
      const result = checkFile(name, bytes);
      return result.ok ? "ok" : result.detail;
    };
    expect(code("a.png", text("<script>alert(1)</script>"))).toBe("file_type");
    expect(code("a.png", jpeg(10, 10))).toBe("file_mismatch");
    expect(code("a.svg", text("<svg/>"))).toBe("file_type");
    expect(code("a.png.exe", png(4, 4))).toBe("file_type");
    expect(code("a.png", new Uint8Array())).toBe("file_type");
  });

  it("отклоняет повреждённые файлы", () => {
    const broken = png(4, 4);
    broken[20] = (broken[20] ?? 0) ^ 1;
    const damaged = { ok: false, code: "UNSUPPORTED_TYPE", detail: "file_damaged" };
    expect(checkFile("a.png", broken)).toEqual(damaged);
    expect(checkFile("a.png", png(4, 4).slice(0, -6))).toEqual(damaged);
    expect(checkFile("a.jpg", jpeg(4, 4, []))).toEqual(damaged);
    expect(checkFile("a.webp", webp(4, 4).slice(0, -1))).toEqual(damaged);
    expect(checkFile("a.pdf", text("%PDF-1.7 обрыв"))).toEqual(damaged);
  });

  it("соблюдает пределы размера и пикселей", () => {
    expect(checkFile("a.png", new Uint8Array(MAX_FILE_BYTES + 1))).toMatchObject({
      detail: "file_size",
    });
    expect(checkFile("a.png", png(4000, 4000)).ok).toBe(true);
    expect(checkFile("a.png", png(4001, 4000))).toMatchObject({ detail: "file_pixels" });
  });
});

describe("cleanFileName", () => {
  it("убирает путь, управляющие символы и смену направления", () => {
    expect(cleanFileName("C:\\tmp\\отчёт.pdf")).toBe("отчёт.pdf");
    expect(cleanFileName("../../a\u0000\u202e.png")).toBe("a.png");
  });

  it("сохраняет расширение длинного имени", () => {
    const name = cleanFileName(`${"а".repeat(300)}.pdf`);
    expect(name).toHaveLength(200);
    expect(name.endsWith(".pdf")).toBe(true);
  });
});
