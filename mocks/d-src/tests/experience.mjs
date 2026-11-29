import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.MOCK_URL ?? 'http://127.0.0.1:8764';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const tablet = await browser.newPage({ viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
page.setDefaultTimeout(1600);
const failures = [];
const count = value => page.waitForFunction(value => document.querySelector('output')?.textContent === value, value, { timeout: 1000 });
const panels = (view = page) => view.locator('.reader-overlay').evaluateAll(elements => elements.map(panel => getComputedStyle(panel).opacity));
const button = name => page.getByRole('button', { name, exact: true });
const openControls = async () => {
  await page.mouse.move(620, 410);
  await page.mouse.move(640, 420);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.reader-overlay'))
    .every(panel => getComputedStyle(panel).opacity === '1'), null, { timeout: 1000 });
};
const keyboardCases = [
  ['初回表示', () => {}, 'ArrowRight', '004'],
  ['中央をクリックして開閉した後', async () => {
    await openControls();
    await page.mouse.click(640, 420);
    await page.mouse.click(640, 420);
    assert.deepEqual(await panels(), ['1', '1']);
    await page.mouse.click(640, 420);
    assert.deepEqual(await panels(), ['0', '0']);
  }, 'ArrowRight', '004'],
  ['ポインターが少し動いた後', openControls, 'ArrowRight', '004'],
  ['ボタンにフォーカスがある', async () => { await openControls(); await button('フルスクリーン').focus(); }, 'ArrowRight', '004'],
  ['同じ綴じ方向をクリックした後', async () => {
    await openControls();
    await page.getByRole('radio', { name: '左綴じ' }).or(button('左綴じ')).click();
  }, 'ArrowRight', '004'],
  ['スライダーにフォーカスがある', async () => { await openControls(); await page.getByRole('slider', { name: 'ページ位置' }).focus(); }, 'ArrowRight', '004'],
  ['フルスクリーン中', async () => {
    await openControls();
    await button('フルスクリーン').click();
    await page.waitForFunction(() => Boolean(document.fullscreenElement));
  }, 'ArrowRight', '004'],
  ['フォーカス中の Space', async () => { await openControls(); await button('フルスクリーン').focus(); }, 'Space', '004'],
  ['PageDown', openControls, 'PageDown', '004'],
  ['PageUp', openControls, 'PageUp', '002'],
];

try {
  for (const variant of ['c', 'd']) {
    const countLabel = number => variant === 'c' ? `${Number(number)} / 8` : `${number} / 008`;
    // Use a portrait reader for C so the same keys can be checked one page at a time.
    await page.setViewportSize(variant === 'c' ? { width: 900, height: 940 } : { width: 1440, height: 900 });
    for (const [name, prepare, key, expected] of keyboardCases) {
      try {
        await page.mouse.move(0, 0);
        await page.goto(`${base}/${variant}/?item=window&page=3&mode=single`);
        await count(countLabel('003'));
        await prepare();
        await page.keyboard.press(key);
        // Wait through browser hit-testing after scrolling before checking the panel.
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.deepEqual(await panels(), ['0', '0'], 'ページ送りでパネルが表示された');
        assert.equal(await page.locator('output').textContent(), countLabel(expected), 'キーでページが移動した');
        if (key === 'Space') assert.equal(await page.evaluate(() => !!document.fullscreenElement), false);
      } catch (error) {
        failures.push(`${variant.toUpperCase()} ${name}: ${error.message}`);
      }
    }
    try {
      await tablet.goto(`${base}/${variant}/?item=window&page=3&dir=rtl`);
      await tablet.locator('output').waitFor({ timeout: 1600 });
      await tablet.touchscreen.tap(410, 580);
      assert.deepEqual(await panels(tablet), ['1', '1']);
      if (variant === 'c') await tablet.getByRole('button', { name: '右綴じ', exact: true }).tap();
      await tablet.touchscreen.tap(410, 580);
      await tablet.keyboard.press('ArrowLeft');
      assert.deepEqual(await panels(tablet), ['0', '0']);
      assert.equal(await tablet.locator('output').textContent(), countLabel('004'));
    } catch (error) {
      failures.push(`${variant.toUpperCase()} タブレットの開閉後・右綴じ: ${error.message}`);
    }
    try {
      await page.goto(`${base}/${variant}/`);
      const roots = page.getByRole('navigation', { name: 'ルート' });
      const trail = page.getByRole('navigation', { name: 'パンくず' });
      await roots.getByRole('link', { name: 'Gallery' }).click();
      await page.getByRole('link', { name: /路地の採集帖/ }).waitFor();
      await roots.getByRole('link', { name: 'Doujin' }).click();
      await page.getByRole('link', { name: /イベント別/ }).click();
      await page.getByRole('link', { name: /短編まとめ/ }).click();
      await page.getByRole('link', { name: /夜を渡る列車/ }).click();
      for (const name of ['Doujin', 'イベント別', '短編まとめ']) await trail.getByRole('link', { name, exact: true }).waitFor();
      await trail.getByRole('link', { name: 'イベント別', exact: true }).click();
      await page.getByRole('heading', { name: 'イベント別', exact: true }).waitFor();
      await trail.getByRole('link', { name: 'Doujin', exact: true }).click();
      await page.getByRole('heading', { name: 'Doujin', exact: true }).waitFor();
      await roots.getByRole('link', { name: 'Comics' }).click();
      await page.getByRole('link', { name: /北窓の観測記/ }).waitFor();
    } catch (error) {
      failures.push(`${variant.toUpperCase()} ルート・掘り下げ・パンくず: ${error.message}`);
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, []);
console.log('Chromium: C・D のキー送りとパネル非表示、複数ルート・掘り下げ・パンくずを確認');
