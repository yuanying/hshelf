import { expect, test } from "vitest";
import { layoutPages } from "./reader-layout";

const portrait = { width: 300, height: 400 };
const landscape = { width: 1440, height: 900 };
const defaults = { direction: "ltr", coverAlone: true } as const;

test("keeps the cover, spread, and leftover page at the same height", () => {
  const layout = layoutPages(Array(6).fill(portrait), landscape, defaults);
  expect(layout.pages.map(page => page.height)).toEqual([900, 900, 900, 900, 900, 900]);
});

test("shows a wide page alone and starts pairing again after it", () => {
  const images = [portrait, portrait, { width: 600, height: 400 }, portrait, portrait, portrait];
  const { stops } = layoutPages(images, landscape, defaults);
  expect(stops.map(stop => stop.pages)).toEqual([[0], [1], [2], [3, 4], [5]]);
});

test("pairs from the first page when the cover is not kept alone", () => {
  const { stops } = layoutPages(Array(4).fill(portrait), landscape, { ...defaults, coverAlone: false });
  expect(stops.map(stop => stop.pages)).toEqual([[0, 1], [2, 3]]);
});

test("shrinks only the units that exceed the width and preserves their aspect ratio", () => {
  const images = [portrait, { width: 490, height: 500 }, { width: 490, height: 500 }, portrait, { width: 1000, height: 400 }, portrait];
  const { pages, stops } = layoutPages(images, { width: 1320, height: 900 }, defaults);
  expect(pages[0].height).toBe(880);
  expect(pages[3].height).toBe(880);
  expect(pages[1].width).toBeCloseTo(660);
  expect(pages[2].height).toBeCloseTo(660 / .98);
  expect(stops[1].width).toBe(1320);
  expect(pages[4]).toMatchObject({ width: 1320, height: 528 });
});

test("keeps pages single in a portrait viewport even when two would fit", () => {
  const { stops } = layoutPages(Array(2).fill(portrait), { width: 800, height: 900 }, { ...defaults, coverAlone: false });
  expect(stops.map(stop => stop.pages)).toEqual([[0], [1]]);
});

test("mirrors page placement without changing the logical order of a spread", () => {
  const { pages, stops } = layoutPages(Array(3).fill(portrait), landscape, { ...defaults, direction: "rtl" });
  expect(pages.map(page => page.x)).toEqual([1350, 675, 0]);
  expect(stops[1]).toMatchObject({ x: 0, pages: [1, 2] });
});
