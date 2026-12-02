import { defineConfig } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: baseURL,
      timeout: 180_000,
        reuseExistingServer: !process.env.CI,
        env: {
          NEXT_PUBLIC_API_URL:
            process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000",
          BETTER_AUTH_URL:
            process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
          BETTER_AUTH_SECRET:
            process.env.BETTER_AUTH_SECRET ??
            "playwright-test-secret-not-for-production",
          DATABASE_URL:
            process.env.DATABASE_URL ??
            "postgresql://test:test@127.0.0.1:5432/inbound_test",
          GOOGLE_CLIENT_ID:
            process.env.GOOGLE_CLIENT_ID ?? "playwright-test-client-id",
          GOOGLE_CLIENT_SECRET:
            process.env.GOOGLE_CLIENT_SECRET ??
            "playwright-test-client-secret",
        },
      },
});
