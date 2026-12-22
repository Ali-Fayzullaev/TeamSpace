import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 3400);
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  globalSetup: "./tests/e2e/global-setup.ts",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // При шести потоках запись журнала PostgreSQL в Docker останавливалась на секунды, и команды
  // отменялись по таймауту. Три потока диск выдерживает.
  workers: process.env.CI ? 2 : 3,
  timeout: 60_000,
  // Запись в базу ждёт диск, на загруженном компьютере до 10 секунд. Скорость меряют scripts/perf.
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  outputDir: "test-results",
  snapshotPathTemplate: "tests/e2e/visual/{platform}/{projectName}/{arg}{ext}",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    locale: "ru-RU",
    storageState: "test-results/e2e/storage-state.json",
    timezoneId: "Europe/Moscow",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "phone",
      use: { ...devices["Pixel 5"], viewport: { width: 390, height: 844 } },
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    // Проверяем production-сборку: сервер разработки компилирует страницы на ходу и даёт случайные задержки.
    command: `pnpm --filter @teamspace/web build && pnpm --filter @teamspace/web start --port ${PORT}`,
    url: `${BASE_URL}/design`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
