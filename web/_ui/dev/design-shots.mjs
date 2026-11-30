// Takes the eight screenshots in design-shots/ from the fake library:
//   npm run dev -- --mode fake-library --port 5199   (in another terminal)
//   node dev/design-shots.mjs [http://127.0.0.1:5199]
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://127.0.0.1:5199";
const out = fileURLToPath(new URL("../design-shots/", import.meta.url));
const atlas = "/Comics/" + encodeURIComponent("北窓の観測記.cbz");
const crowded = "/Comics/" + encodeURIComponent("連載");
const viewports = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };

const browser = await chromium.launch();
for (const [name, viewport] of Object.entries(viewports)) {
  const mobile = name === "mobile";
  const context = await browser.newContext({ baseURL: base, viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const shot = screen => page.screenshot({ path: `${out}${screen}-${name}.png` });

  // Leave bookmarks behind, as a few evenings of reading would.
  const shelf = await (await page.request.get(`/api/entries${crowded}`)).json();
  const books = shelf.entries.filter(entry => entry.pageCount > 20);
  const read = [[books[40], 11], [books[9], 57], [books[23], 3], [books[2], 18], [books[5], 30], [{ path: "/Doujin/Night Train" }, 2]];
  for (const [book, index] of [...read, [{ path: decodeURIComponent(atlas) }, 5]]) {
    await page.goto(`/read${book.path.split("/").map(encodeURIComponent).join("/")}?page=${index}`);
    await page.locator(".reader-sheet").first().waitFor();
    await page.waitForTimeout(400);
  }

  await page.goto("/");
  await page.getByRole("list", { name: "コレクション" }).waitFor();
  await page.waitForLoadState("networkidle");
  await shot("top");

  await page.goto(`/shelf${crowded}`);
  await page.getByRole("list", { name: "フォルダの中身" }).waitFor();
  await page.waitForLoadState("networkidle");
  await shot("shelf");

  await page.goto(`/book${atlas}`);
  await page.getByRole("link", { name: /直前のページ/ }).waitFor();
  await page.waitForLoadState("networkidle");
  await shot("book");

  await page.goto(`/read${atlas}?page=5`);
  await page.locator(".reader-sheet").first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.mouse.click(viewport.width / 2, viewport.height / 2);
  await page.getByRole("slider", { name: "ページ位置" }).waitFor();
  await page.waitForTimeout(300);
  await shot("reader");

  await context.close();
}
await browser.close();
