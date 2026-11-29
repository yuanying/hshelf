export function layoutPages(images, viewport, { direction = 'ltr', start = 1, allowSpread = true } = {}) {
  const { width, height } = viewport;
  const ratios = images.map(image => image.width / image.height);
  const portraits = ratios.filter(ratio => ratio <= 1).sort((a, b) => a - b);
  const mid = Math.floor(portraits.length / 2);
  const median = portraits.length ? (portraits[mid] + portraits[Math.floor((portraits.length - 1) / 2)]) / 2 : 1;
  const spreadHeight = Math.min(height, width / (2 * median));
  const spread = allowSpread && portraits.length > 0 && width > height && spreadHeight >= height * .6;
  const pageHeight = spread ? spreadHeight : Math.min(height, width / median);
  const pages = [];
  const stops = [];
  let x = 0;
  for (let i = 0; i < ratios.length;) {
    const pair = spread && (i > 0 || start === 2) && ratios[i] <= 1 && ratios[i + 1] <= 1;
    const group = pair ? ratios.slice(i, i + 2) : [ratios[i]];
    const ratio = group.reduce((sum, value) => sum + value, 0);
    const unitWidth = Math.min(width, pageHeight * ratio);
    const unitHeight = Math.min(pageHeight, width / ratio);
    const stop = { x, width: unitWidth, pages: [] };
    for (const imageRatio of group) {
      const imageWidth = unitHeight * imageRatio;
      stop.pages.push(i + 1);
      pages.push({ number: ++i, x, width: imageWidth, height: unitHeight });
      x += imageWidth;
    }
    stops.push(stop);
  }
  if (direction === 'rtl') {
    for (const item of [...pages, ...stops]) item.x = x - item.x - item.width;
  }
  return { width: x, pageHeight, spread, pages, stops };
}
