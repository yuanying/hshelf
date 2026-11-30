// design-shots/ の 8 枚を fake-library から撮り直す。
//   npx vite --mode fake-library --port 5179 --strictPort &
//   node dev/design-shots.mjs http://127.0.0.1:5179 [light|dark]
// 配色はブラウザの prefers-color-scheme で選ぶ (既定は light。リーダーはどちらでも暗い地)。
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://127.0.0.1:5179";
const colorScheme = process.argv[3] === "dark" ? "dark" : "light";
const out = fileURLToPath(new URL("../design-shots/", import.meta.url));
const atlas = "/Comics/" + encodeURIComponent("北窓の観測記.cbz");
const visits = [
  `/read/Doujin/Night%20Train?page=4`,
  `/read/Comics/${encodeURIComponent("潮と地図.zip")}?page=2`,
  `/read${atlas}?page=23`,
];
const devices = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

const browser = await chromium.launch();
for (const [name, options] of Object.entries(devices)) {
  const context = await browser.newContext({ ...options, deviceScaleFactor: 1, locale: "ja-JP", colorScheme });
  const page = await context.newPage();
  const shot = async (screen, url, prepare) => {
    await page.goto(base + url);
    await page.waitForLoadState("networkidle");
    if (prepare) await prepare();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}${screen}-${name}.png` });
  };
  // トップの「続きから」に並ぶよう、何冊かを開いておく。
  for (const url of visits) {
    await page.goto(base + url);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
  }
  await shot("top", "/");
  await shot("shelf", "/shelf/Comics");
  await shot("book", `/book${atlas}?from=23`);
  await shot("reader", `/read${atlas}?page=23`, async () => {
    const box = page.viewportSize();
    if (box) await page.mouse.click(box.width / 2, box.height / 2);
    await page.getByRole("slider", { name: "ページ位置" }).waitFor();
  });
  await context.close();
}
await browser.close();
