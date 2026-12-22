/** Съёмка: кадры прямо из браузера, речь, субтитры и сборка ролика через ffmpeg. */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fail, root } from "../lib/local-stack.mjs";

const WIDTH = 1920;
const HEIGHT = 1080;
/** Нижняя полоса для субтитров: они не закрывают интерфейс. */
const STRIP = 100;
export const STAGE = { width: WIDTH, height: HEIGHT - STRIP };
const BACK = "0x0E121B";

function ffmpeg(args) {
  const result = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { encoding: "utf8" });
  if (result.error) fail("Для записи нужен ffmpeg в PATH.");
  if (result.status !== 0) throw new Error(result.stderr);
}
const duration = (file) =>
  Number(
    execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
      {
        encoding: "utf8",
      },
    ),
  );
const now = () => Date.now() / 1000;
const wait = (seconds) => new Promise((done) => setTimeout(done, Math.max(0, seconds * 1000)));

/** Пишет кадры страницы на диск с отметками времени. Новый кадр приходит при каждом изменении. */
async function capture(page, dir) {
  mkdirSync(dir, { recursive: true });
  const frames = [];
  const session = await page.context().newCDPSession(page);
  session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = resolve(dir, `${String(frames.length).padStart(5, "0")}.jpg`);
    writeFileSync(file, Buffer.from(data, "base64"));
    frames.push({ file, at: metadata.timestamp });
    void session.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await session.send("Page.startScreencast", { format: "jpeg", quality: 94, everyNthFrame: 1 });
  return { frames, stop: () => session.send("Page.stopScreencast").catch(() => {}) };
}

/** Последовательность кадров с их настоящими длительностями. */
function timeline(frames, start, end, file) {
  const first = frames.findLastIndex((frame) => frame.at <= start);
  const used = frames.slice(Math.max(0, first)).filter((frame) => frame.at < end);
  const lines = used.map((frame, i) => {
    const from = Math.max(frame.at, start);
    const to = used[i + 1]?.at ?? end;
    return `file '${frame.file.replaceAll("\\", "/")}'\nduration ${Math.max(0.001, to - from).toFixed(4)}`;
  });
  lines.push(`file '${used.at(-1).file.replaceAll("\\", "/")}'`);
  writeFileSync(file, lines.join("\n"));
}

/** Фразы субтитров: по предложениям, время делится по длине текста. */
function subtitles(beats) {
  const cues = [];
  for (const beat of beats) {
    const parts = beat.text.match(/[^.!?]+[.!?]+/g).map((part) => part.trim());
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    let at = beat.at;
    for (const part of parts) {
      const length = (beat.length * part.length) / total;
      cues.push({ from: at, to: at + length, text: part });
      at += length;
    }
  }
  return cues;
}
const clock = (seconds, comma) => {
  const ms = Math.round(seconds * 1000);
  const pad = (value, size = 2) => String(value).padStart(size, "0");
  const base = `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}`;
  return comma ? `${base},${pad(ms % 1000, 3)}` : `${base}.${pad(Math.floor((ms % 1000) / 10))}`;
};

export function createFilm(out, script) {
  const work = resolve(root, "tmp/film");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const lines = Object.values(script);
  // Голос читает латиницу по буквам, поэтому номер задачи для него записан так, как звучит.
  const spoken = lines.map((line) => line.replaceAll("WEB-24", "вэб двадцать четыре"));
  writeFileSync(resolve(work, "lines.json"), JSON.stringify(spoken));
  const speech = spawnSync(
    "powershell.exe",
    [
      ...[
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        resolve(root, "scripts/demo/speak.ps1"),
      ],
      ...["-Lines", resolve(work, "lines.json"), "-OutDir", work],
    ],
    { encoding: "utf8" },
  );
  if (speech.status !== 0)
    fail(`Озвучка не создана (нужен русский голос Windows): ${speech.stderr}`);
  const voice = Object.fromEntries(
    Object.keys(script).map((key, i) => {
      const file = resolve(work, `${i}.wav`);
      return [key, { file, length: duration(file), text: script[key] }];
    }),
  );

  const scenes = [];
  const beats = [];
  return {
    /** Одна сцена: одна страница на весь экран, две рядом или телефон по центру. */
    async scene(pages, layout, action) {
      const index = scenes.length;
      const streams = await Promise.all(
        pages.map((page, i) => capture(page, resolve(work, `s${index}-${i}`))),
      );
      await wait(0.4);
      const start = now();
      const marks = [];
      /** Начинает фразу и ждёт, пока она прозвучит, даже если действие закончилось раньше. */
      const say = async (key, act = async () => {}) => {
        const at = now();
        marks.push({ key, at: at - start });
        await act();
        await wait(at + voice[key].length + 0.45 - now());
      };
      await action(say);
      const end = now();
      for (const stream of streams) await stream.stop();
      const offset = scenes.reduce((sum, scene) => sum + scene.length, 0);
      for (const mark of marks) beats.push({ ...voice[mark.key], at: offset + mark.at });
      scenes.push({ length: end - start });

      const inputs = streams.flatMap((stream, i) => {
        const list = resolve(work, `s${index}-${i}.txt`);
        timeline(stream.frames, start, end, list);
        return ["-f", "concat", "-safe", "0", "-i", list];
      });
      const { width, height } = STAGE;
      const filter = {
        full: `[0:v]fps=30,scale=${width}:${height}:flags=lanczos[v]`,
        pair: `[0:v]fps=30,scale=${width / 2 - 2}:${height}:flags=lanczos,pad=${width / 2}:${height}:0:0:${BACK}[a];[1:v]fps=30,scale=${width / 2 - 2}:${height}:flags=lanczos,pad=${width / 2}:${height}:2:0:${BACK}[b];[a][b]hstack[v]`,
        phone: `[0:v]fps=30,scale=-2:${height - 40}:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:20:${BACK}[v]`,
      }[layout];
      ffmpeg([
        ...inputs,
        ...["-filter_complex", `${filter};[v]pad=${WIDTH}:${HEIGHT}:0:0:${BACK},setsar=1[o]`],
        ...["-map", "[o]", "-t", String(end - start), "-r", "30", "-c:v", "libx264", "-crf", "14"],
        ...["-preset", "fast", "-pix_fmt", "yuv420p", resolve(work, `s${index}.mp4`)],
      ]);
    },

    /** Склейка сцен, речь и субтитры: вшитые в полосу и отдельным файлом. */
    finish() {
      writeFileSync(
        resolve(work, "scenes.txt"),
        scenes.map((_, i) => `file 's${i}.mp4'`).join("\n"),
      );
      const cues = subtitles(beats);
      writeFileSync(
        `${out}.srt`,
        cues
          .map(
            (cue, i) =>
              `${i + 1}\n${clock(cue.from, true)} --> ${clock(cue.to, true)}\n${cue.text}\n`,
          )
          .join("\n"),
      );
      writeFileSync(
        resolve(work, "subs.ass"),
        `[Script Info]\nScriptType: v4.00+\nPlayResX: ${WIDTH}\nPlayResY: ${HEIGHT}\nWrapStyle: 0\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,OutlineColour,BackColour,Bold,Alignment,MarginL,MarginR,MarginV,BorderStyle,Outline,Shadow\nStyle: Base,Segoe UI Semibold,38,&H00FFFFFF,&H001B120E,&H001B120E,0,2,60,60,24,1,0,0\n\n[Events]\nFormat: Layer,Start,End,Style,Text\n${cues
          .map((cue) => `Dialogue: 0,${clock(cue.from)},${clock(cue.to)},Base,${cue.text}`)
          .join("\n")}\n`,
      );
      const delays = beats.map(
        (beat, i) =>
          `[${i + 1}:a]aresample=48000,adelay=${Math.round(beat.at * 1000)}:all=1[a${i}]`,
      );
      // Путь к субтитрам — относительный: двоеточие диска в фильтре пришлось бы экранировать.
      const result = spawnSync(
        "ffmpeg",
        [
          ...["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "scenes.txt"],
          ...beats.flatMap((beat) => ["-i", beat.file]),
          "-filter_complex",
          `[0:v]ass=subs.ass[v];${delays.join(";")};${beats.map((_, i) => `[a${i}]`).join("")}amix=inputs=${beats.length}:normalize=0,loudnorm=I=-16:TP=-1.5,apad[a]`,
          ...["-map", "[v]", "-map", "[a]", "-shortest", "-c:v", "libx264", "-crf", "20"],
          ...[
            "-preset",
            "slow",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            "-ar",
            "48000",
          ],
          ...["-movflags", "+faststart", `${out}.mp4`],
        ],
        { cwd: work, encoding: "utf8" },
      );
      if (result.status !== 0) throw new Error(result.stderr);
      return { seconds: duration(`${out}.mp4`), scenes: scenes.map((scene) => scene.length) };
    },
  };
}
