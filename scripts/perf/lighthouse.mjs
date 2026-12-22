#!/usr/bin/env node
/** Раздел 10.2: медиана LCP и CLS главного экрана за пять холодных запусков Lighthouse в мобильном профиле. */
import { chromium } from "@playwright/test";
import lighthouse from "lighthouse";
import { readStack, signIn } from "../lib/local-stack.mjs";
import { APP_URL, LOAD_PASSWORD, environment, loadEmail, percentile, save } from "./lib.mjs";

const RUNS = 5;
const PORT = 9333;
const stack = readStack();
const session = await signIn(stack, loadEmail(1, 5), LOAD_PASSWORD);
const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
const chunks = value.match(/.{1,3180}/g) ?? [];
const cookie = chunks
  .map(
    (chunk, i) =>
      `${chunks.length === 1 ? "sb-127-auth-token" : `sb-127-auth-token.${i}`}=${chunk}`,
  )
  .join("; ");

const pages = { today: "/w/load-1/today", login: "/login" };
const runs = {};
let version;
for (const [name, path] of Object.entries(pages)) {
  runs[name] = [];
  for (let i = 0; i < RUNS; i++) {
    // Новый браузер на каждый запуск: кэш и соединения пустые.
    const browser = await chromium.launch({ args: [`--remote-debugging-port=${PORT}`] });
    version = browser.version();
    const report = await lighthouse(APP_URL + path, {
      port: PORT,
      output: "json",
      logLevel: "error",
      onlyCategories: ["performance", "accessibility"],
      formFactor: "mobile",
      extraHeaders: name === "login" ? {} : { Cookie: cookie },
    });
    await browser.close();
    const { audits, categories, finalDisplayedUrl } = report.lhr;
    if (new URL(finalDisplayedUrl).pathname !== path)
      throw new Error(`Открылась ${finalDisplayedUrl}`);
    const run = {
      lcpMs: Math.round(audits["largest-contentful-paint"].numericValue),
      cls: Math.round(audits["cumulative-layout-shift"].numericValue * 1000) / 1000,
      fcpMs: Math.round(audits["first-contentful-paint"].numericValue),
      tbtMs: Math.round(audits["total-blocking-time"].numericValue),
      transferKb: Math.round(audits["total-byte-weight"].numericValue / 1024),
      performance: Math.round(categories.performance.score * 100),
      accessibility: Math.round(categories.accessibility.score * 100),
    };
    runs[name].push(run);
    console.log(name, JSON.stringify(run));
  }
}
const median = (name, key) =>
  percentile(
    runs[name].map((run) => run[key]),
    0.5,
  );
const medians = Object.fromEntries(
  Object.keys(pages).map((name) => [
    name,
    { lcpMs: median(name, "lcpMs"), cls: median(name, "cls") },
  ]),
);
save("lighthouse", {
  environment: { ...environment(), browser: `Chromium ${version}` },
  profile: "Lighthouse mobile: 412 × 823, медленная 4G и замедление процессора ×4 (моделируются)",
  threshold: { lcpMs: 2500, cls: 0.1 },
  medians,
  runs,
});
console.log(medians);
if (medians.today.lcpMs > 2500 || medians.today.cls > 0.1) process.exit(1);
