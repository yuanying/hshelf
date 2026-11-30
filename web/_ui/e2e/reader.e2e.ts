import { expect, test } from "@playwright/test";

const comics = "/Samples/comics";
const blueHour = `${comics}/The%20Blue%20Hour`;
const copperSky = `${comics}/Copper%20Sky.cbz`;
const mossTrail = `${comics}/series/Moss%20Trail.zip`;

test("page keys turn without showing the panel, even with a focused panel control", async ({ page }) => {
  await page.goto(`/read${copperSky}?page=0`);
  const position = page.getByRole("slider", { name: "ページ位置" });
  const list = page.getByRole("link", { name: "← ページ一覧" });

  await expect(page.getByRole("img", { name: "ページ 1: p1.png" })).toBeInViewport({ ratio: 0.9 });
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("img", { name: "ページ 2: p2.jpg" })).toBeInViewport({ ratio: 0.9 });
  await expect(list).toBeHidden();

  await page.mouse.click(500, 360);
  await expect(position).toHaveAttribute("aria-valuetext", "2 / 3");
  await page.getByRole("button", { name: "この本の読み方" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(list).toBeHidden();

  await page.mouse.click(500, 360);
  await expect(position).toHaveAttribute("aria-valuetext", "1 / 3");
});

for (const direction of ["ltr", "rtl"] as const) {
  test(`mouse drag turns forward in ${direction} binding`, async ({ page, request }) => {
    const saved = await request.put(`/api/reading${mossTrail}`, { data: { direction } });
    expect(saved.ok()).toBe(true);
    await page.goto(`/read${mossTrail}?page=0`);
    await expect(page.getByRole("img", { name: "ページ 1: chapter 1/p1.png" })).toBeInViewport({ ratio: 0.9 });
    await page.mouse.move(direction === "ltr" ? 750 : 250, 360);
    await page.mouse.down();
    await page.mouse.move(direction === "ltr" ? 250 : 750, 360, { steps: 6 });
    await page.mouse.up();

    await expect(page.getByRole("img", { name: "ページ 2: chapter 1/p2.jpg" })).toBeInViewport({ ratio: 0.9 });
    await page.mouse.click(500, 360);
    await expect(page.getByRole("slider", { name: "ページ位置" })).toHaveAttribute("aria-valuetext", "2 / 3");
  });
}

test("opening a book after saving folder settings uses the newly inherited spread", async ({ page, request }) => {
  const reset = await request.put(`/api/reading${comics}`, { data: { coverAlone: null } });
  expect(reset.ok()).toBe(true);
  await page.goto("/shelf/Samples/comics");
  await page.getByRole("button", { name: "このフォルダ以下の読み方" }).click();
  const dialog = page.getByRole("dialog");

  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  await page.route(`**/api/reading${comics}`, async route => {
    if (route.request().method() === "PUT") await paused;
    await route.continue();
  });
  await dialog.getByLabel("表紙").selectOption("false");
  const saving = page.waitForRequest(request => request.method() === "PUT" && request.url().endsWith(`/api/reading${comics}`));
  await dialog.getByRole("button", { name: "保存" }).click();
  try {
    await saving;
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "閉じる" })).toBeDisabled();
  } finally {
    release();
  }

  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: /The Blue Hour/ }).click();
  await page.getByRole("link", { name: "最初から読む" }).click();
  await expect(page.getByRole("img", { name: "ページ 1: p1.png" })).toBeInViewport();
  await page.mouse.click(500, 360);
  await expect(page.getByRole("slider", { name: "ページ位置" })).toHaveAttribute("aria-valuetext", "1–2 / 3");
});

test("the reader's page list link highlights the page just read", async ({ page }) => {
  await page.goto(`/read${blueHour}?page=1`);
  await expect(page.getByRole("img", { name: "ページ 2: p2.jpg" })).toBeInViewport();
  await page.mouse.click(500, 360);
  await page.getByRole("link", { name: "← ページ一覧" }).click();
  await expect(page.getByRole("link", { name: "ページ 002、直前のページ" })).toHaveAttribute("aria-current", "true");
});

test("opens a marked video page in the reader's native player", async ({ page }) => {
  await page.goto("/book/Samples/Clips");
  await page.getByRole("link", { name: /ページ 001.*動画/ }).click();
  await page.getByRole("button", { name: "ページ 1 の動画を再生" }).click();
  const player = page.getByRole("dialog", { name: "p1.mp4" });
  const video = player.locator("video[controls]");
  await expect(video).toBeVisible();
  await expect.poll(() => video.evaluate(element => (element as HTMLVideoElement).videoWidth)).toBe(64);
  await expect(player.getByRole("link", { name: "動画をダウンロード" })).toBeVisible();
});

test("an unreadable page is a stop that you can turn past", async ({ page }) => {
  await page.goto("/read/Samples/Damaged?page=0");
  await expect(page.getByRole("img", { name: "ページ 1: p1.jpg" })).toBeInViewport({ ratio: 0.9 });
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("この画像は読めません")).toBeInViewport({ ratio: 0.9 });
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("img", { name: "ページ 3: p3.jpg" })).toBeInViewport({ ratio: 0.9 });
});

test("continue reading restores the page after leaving the reader", async ({ page }) => {
  await page.goto(`/read${copperSky}?page=0`);
  await expect(page.getByRole("img", { name: "ページ 1: p1.png" })).toBeInViewport({ ratio: 0.9 });
  await page.keyboard.press("PageDown");
  await page.mouse.click(500, 360);
  await page.getByRole("link", { name: "← ページ一覧" }).click();
  await page.getByRole("link", { name: "続きから読む" }).click();
  await expect(page.getByRole("img", { name: "ページ 2: p2.jpg" })).toBeInViewport({ ratio: 0.9 });
});
