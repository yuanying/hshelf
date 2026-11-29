import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveReading } from './reading.mjs';

const path = ['comics', 'vault', 'island'];

test('配下のフォルダと本にルートの値と由来を引き継ぐ', () => {
  const values = { comics: { direction: 'rtl' } };
  for (const target of [path.slice(0, 2), path]) {
    assert.deepEqual(resolveReading(target, values).direction, { value: 'rtl', source: 'comics' });
  }
});

test('本の上書きは上位より優先され、別の項目の継承は残る', () => {
  assert.deepEqual(resolveReading(path, {
    comics: { direction: 'rtl' }, vault: { cover: 'paired' }, island: { direction: 'ltr' },
  }), {
    direction: { value: 'ltr', source: 'island' }, cover: { value: 'paired', source: 'vault' },
  });
});

test('項目を継承に戻すと直近の上位設定が再び有効になる', () => {
  assert.deepEqual(resolveReading(path, {
    comics: { direction: 'ltr' }, vault: { direction: 'rtl' }, island: { direction: '' },
  }).direction, { value: 'rtl', source: 'vault' });
});
