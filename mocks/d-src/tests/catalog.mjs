import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = `${process.env.MOCK_URL ?? 'http://127.0.0.1:8764'}/c/`;
const browser = await chromium.launch();
const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const phone = await browser.newPage({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
desktop.setDefaultTimeout(4000);
phone.setDefaultTimeout(4000);
const open = (view, query) => view.goto(`${base}?${query}`);
const status = (view, value) => view.waitForFunction(value => document.querySelector('output')?.textContent === value, value, { timeout: 2000 });
const back = view => view.getByRole('link', { name: '← ページ一覧', exact: true });
const overlay = view => view.locator('.reader-top').evaluate(el => getComputedStyle(el).opacity);

try {
  await open(desktop, 'item=window&page=3');
  for (const [width, height, expected] of [[1440, 900, '2–3'], [1024, 768, '2–3'], [820, 1180, '3']]) {
    await desktop.setViewportSize({ width, height });
    await status(desktop, `${expected} / 8`);
    const targetHeight = Math.min(height, width / (expected.includes('–') ? 1.5 : .75));
    await desktop.waitForFunction(height => Math.abs(document.querySelector('.reader-sheet').getBoundingClientRect().height - height) < 1, targetHeight);
    const sheets = await desktop.locator('.reader-sheet').evaluateAll(elements => elements.map(el => ({ page: Number(el.dataset.page), height: el.getBoundingClientRect().height })));
    const portrait = sheets.filter(sheet => sheet.page !== 5);
    assert.ok(portrait.every(sheet => sheet.height === portrait[0].height), `縦長の高さは ${width}×${height} で全単位共通`);
    assert.equal(await back(desktop).isVisible(), false, 'パネルを隠すとページ一覧リンクも隠れる');
  }
  await desktop.setViewportSize({ width: 1440, height: 900 });
  await status(desktop, '2–3 / 8');
  const neighbor = await desktop.locator('.reader-sheet[data-page="1"], .reader-sheet[data-page="4"]').evaluateAll(sheets => sheets.map(sheet => {
    const box = sheet.getBoundingClientRect();
    return box.right > 0 && box.left < innerWidth && getComputedStyle(sheet.parentElement).filter === 'none';
  }));
  assert.deepEqual(neighbor, [true, true], '画面に見える左右の隣のページも減光しない');
  const x = page => desktop.locator(`.reader-sheet[data-page="${page}"]`).evaluate(sheet => sheet.getBoundingClientRect().left);
  assert.ok(await x(2) < await x(3), '左綴じの見開きは左から右');
  await desktop.mouse.move(1150, 450);
  await desktop.mouse.down();
  await desktop.mouse.move(250, 450, { steps: 8 });
  await desktop.mouse.up();
  await status(desktop, '4 / 8');
  await open(desktop, 'item=window&page=3');
  await status(desktop, '2–3 / 8');
  await desktop.mouse.move(680, 390);
  await desktop.mouse.move(700, 400);
  await desktop.getByRole('button', { name: '右綴じ', exact: true }).click();
  assert.ok(await x(3) < await x(2), '右綴じの見開きは右から左');
  await desktop.getByRole('button', { name: '1ページずらす' }).click();
  await status(desktop, '3–4 / 8');
  await desktop.keyboard.press('ArrowLeft');
  await status(desktop, '5 / 8');
  assert.equal(await overlay(desktop), '0');

  await desktop.mouse.move(700, 400);
  await desktop.keyboard.press('Escape');
  assert.equal(await overlay(desktop), '0');
  await status(desktop, '5 / 8');
  await desktop.mouse.move(710, 405);
  await desktop.getByRole('button', { name: 'フルスクリーン', exact: true }).click();
  await desktop.waitForFunction(() => !!document.fullscreenElement);
  await desktop.keyboard.press('Escape');
  await desktop.waitForFunction(() => !document.fullscreenElement);
  await status(desktop, '5 / 8');
  assert.equal(await overlay(desktop), '0');
  await desktop.mouse.move(700, 430);
  await desktop.mouse.move(720, 450);
  await back(desktop).click();
  await desktop.getByRole('heading', { name: 'ページ一覧' }).waitFor();
  const previous = desktop.getByRole('link', { name: 'ページ 005、横長' });
  assert.equal(await previous.getAttribute('aria-current'), 'true');
  await desktop.getByRole('link', { name: '作品一覧', exact: true }).click();
  await desktop.getByRole('heading', { name: 'Comics', exact: true }).waitFor();

  await open(phone, 'item=window&page=8');
  await status(phone, '8 / 8');
  const mobileHeights = await phone.locator('.reader-sheet:not([data-page="5"])').evaluateAll(sheets => [...new Set(sheets.map(sheet => sheet.getBoundingClientRect().height))]);
  assert.deepEqual(mobileHeights, [480]);
  assert.equal(await back(phone).isVisible(), false);
  await phone.setViewportSize({ width: 360, height: 430 });
  await phone.touchscreen.tap(180, 220);
  assert.ok((await back(phone).boundingBox()).height >= 44);
  await back(phone).tap();
  await phone.waitForFunction(() => scrollY > 0);
  assert.equal(await phone.getByRole('link', { name: 'ページ 008' }).getAttribute('aria-current'), 'true');

  await open(desktop, 'item=window&page=8');
  await status(desktop, '8 / 8');
  await desktop.keyboard.down('ArrowLeft');
  await desktop.keyboard.down('ArrowLeft');
  await desktop.keyboard.up('ArrowLeft');
  await desktop.getByRole('region', { name: '読了' }).getByRole('heading', { name: '読了' }).waitFor();
  assert.ok(new URL(desktop.url()).searchParams.has('end'), '押し続けても読了画面に留まる');
  await desktop.getByRole('link', { name: 'ページ一覧に戻る', exact: true }).click();
  assert.equal(await desktop.getByRole('link', { name: 'ページ 008' }).getAttribute('aria-current'), 'true');
  // A root setting reaches a nested book; a reader change affects only that book.
  await open(desktop, 'item=comics');
  await desktop.getByRole('button', { name: 'このフォルダ以下の読み方' }).click();
  const dialog = desktop.getByRole('dialog');
  await dialog.getByLabel('綴じ方向').selectOption('rtl');
  await dialog.getByRole('button', { name: '保存' }).click();
  await open(desktop, 'item=island&page=3');
  await status(desktop, '2–3 / 7');
  assert.equal(await desktop.locator('.catalog-stage').getAttribute('dir'), 'rtl');
  await desktop.mouse.move(700, 430);
  await desktop.mouse.move(720, 450);
  await desktop.getByRole('button', { name: 'この本の読み方' }).click();
  await dialog.getByText(/継承中：Comics から.*右綴じ/).waitFor();
  await desktop.keyboard.press('Escape');
  await desktop.getByRole('button', { name: '左綴じ', exact: true }).click();
  await desktop.reload();
  await status(desktop, '2–3 / 7');
  assert.equal(await desktop.locator('.catalog-stage').getAttribute('dir'), 'ltr');
  await open(desktop, 'item=coast&page=2');
  await status(desktop, '2–3 / 7');
  assert.equal(await desktop.locator('.catalog-stage').getAttribute('dir'), 'rtl');
  await open(desktop, 'item=island');
  await desktop.getByRole('button', { name: 'この本の読み方' }).click();
  await dialog.getByText(/この本で設定.*左綴じ/).waitFor();
  await dialog.getByLabel('綴じ方向').selectOption('');
  await dialog.getByRole('button', { name: '保存' }).click();
  await desktop.getByRole('link', { name: 'ページ 003', exact: true }).click();
  await status(desktop, '2–3 / 7');
  assert.equal(await desktop.locator('.catalog-stage').getAttribute('dir'), 'rtl');
} finally {
  await browser.close();
}
console.log('Chromium: 案 C の配置・減光なし・一覧復帰・Esc・読了・設定の継承と上書きを確認');
