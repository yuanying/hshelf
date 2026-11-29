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
    assert.ok(await back(desktop).isVisible());
  }
  await desktop.setViewportSize({ width: 1440, height: 900 });
  await status(desktop, '2–3 / 8');
  const neighbor = await desktop.locator('.reader-sheet[data-page="1"], .reader-sheet[data-page="4"]').evaluateAll(sheets => sheets.map(sheet => {
    const box = sheet.getBoundingClientRect();
    return box.right > 0 && box.left < innerWidth && getComputedStyle(sheet.parentElement).filter !== 'none';
  }));
  assert.deepEqual(neighbor, [true, true], '画面に見える左右の隣のページは減光される');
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
  assert.ok((await back(phone).boundingBox()).height >= 44);
  await phone.setViewportSize({ width: 360, height: 430 });
  await back(phone).tap();
  await phone.waitForFunction(() => scrollY > 0);
  assert.equal(await phone.getByRole('link', { name: 'ページ 008' }).getAttribute('aria-current'), 'true');

  await open(desktop, 'item=window&page=8');
  await status(desktop, '8 / 8');
  await desktop.keyboard.down('ArrowRight');
  await desktop.keyboard.down('ArrowRight');
  await desktop.keyboard.up('ArrowRight');
  await desktop.getByRole('region', { name: '読了' }).getByRole('heading', { name: '読了' }).waitFor();
  assert.ok(new URL(desktop.url()).searchParams.has('end'), '押し続けても読了画面に留まる');
  await desktop.getByRole('link', { name: 'ページ一覧に戻る', exact: true }).click();
  assert.equal(await desktop.getByRole('link', { name: 'ページ 008' }).getAttribute('aria-current'), 'true');
} finally {
  await browser.close();
}
console.log('Chromium: 案 C の共通高さ・見開き・両綴じ・減光・一覧復帰・Esc・読了を確認');
