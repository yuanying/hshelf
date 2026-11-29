import type { ReadingValues } from "./api";

type Dimensions = { width: number; height: number };
type PageBox = Dimensions & { x: number };
type Stop = { x: number; width: number; pages: number[] };

export function layoutPages(images: readonly Dimensions[], viewport: Dimensions, { direction, coverAlone }: ReadingValues) {
  const { width, height } = viewport;
  const ratios = images.map(page => page.width / page.height);
  const portraits = ratios.filter(ratio => ratio <= 1).sort((a, b) => a - b);
  const middle = Math.floor(portraits.length / 2);
  const median = portraits.length
    ? (portraits[middle] + portraits[Math.floor((portraits.length - 1) / 2)]) / 2
    : 1;
  const spreadHeight = Math.min(height, width / (2 * median));
  const spread = portraits.length > 0 && width > height && spreadHeight >= 0.6 * height;
  const baseHeight = spread ? spreadHeight : Math.min(height, width / median);
  const pages: PageBox[] = [];
  const stops: Stop[] = [];
  let x = 0;

  for (let index = 0; index < ratios.length;) {
    const first = ratios[index];
    const pair = spread && (!coverAlone || index > 0) && first <= 1 && ratios[index + 1] <= 1;
    const group = pair ? [first, ratios[index + 1]] : [first];
    const unitRatio = pair ? first + ratios[index + 1] : first;
    const unitHeight = Math.min(baseHeight, width / unitRatio);
    const stop = { x, width: Math.min(width, baseHeight * unitRatio), pages: [] as number[] };
    for (const ratio of group) {
      const pageWidth = unitHeight * ratio;
      pages.push({ x, width: pageWidth, height: unitHeight });
      stop.pages.push(index++);
      x += pageWidth;
    }
    stops.push(stop);
  }

  if (direction === "rtl") {
    for (const box of [...pages, ...stops]) box.x = x - box.x - box.width;
  }

  return { width: x, pages, stops };
}
