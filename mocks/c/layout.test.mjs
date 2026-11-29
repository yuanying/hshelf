import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { layoutPages } from './layout.mjs';

const portrait = { width: 300, height: 400 };
const landscape = { width: 1440, height: 900 };
const stops = layout => layout.stops.map(stop => stop.pages);

test('大きく表示しても縦長の表紙・見開き・余った1枚に高さの段差がない', () => {
  const layout = layoutPages(Array(6).fill(portrait), landscape);
  assert.deepEqual(layout.pages.map(page => page.height), [900, 900, 900, 900, 900, 900]);
});

test('横長は単独で、直後の縦長ページから組を作り直す', () => {
  const images = [portrait, portrait, { width: 600, height: 400 }, portrait, portrait, portrait];
  assert.deepEqual(stops(layoutPages(images, landscape)), [[1], [2], [3], [4, 5], [6]]);
});

test('組の開始をずらすと表紙から2枚ずつ組む', () => {
  const images = Array(4).fill(portrait);
  assert.deepEqual(stops(layoutPages(images, landscape, { start: 2 })), [[1, 2], [3, 4]]);
});

test('幅を超える見開きと横長だけを、単位ごとに縦横比を保って縮める', () => {
  const images = [portrait, { width: 490, height: 500 }, { width: 490, height: 500 }, portrait, { width: 1000, height: 400 }];
  const layout = layoutPages(images, { width: 1320, height: 900 });
  assert.equal(layout.pages[0].height, layout.pages[3].height);
  assert.equal(layout.pages[1].height, layout.pages[2].height);
  assert.ok(layout.pages[1].height < layout.pages[0].height);
  assert.equal(layout.stops[1].width, 1320);
  assert.equal(layout.pages[4].width, 1320);
  assert.equal(layout.pages[4].height, 528);
});
