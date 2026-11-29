import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

const listen = "127.0.0.1:19292";
const baseURL = `http://${listen}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.e2e.ts",
  workers: 1,
  use: { baseURL, browserName: "chromium", viewport: { width: 1000, height: 720 }, trace: "retain-on-failure" },
  webServer: {
    command: "sh web/_ui/e2e/serve.sh",
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    env: { HSHELF_E2E_LISTEN: listen },
    url: `${baseURL}/healthz`,
    gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
  },
});
