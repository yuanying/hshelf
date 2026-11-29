export type Work = {
  id: string;
  title: string;
  subtitle: string;
  kind: 'CBZ' | 'ZIP' | '漫画フォルダ' | '画像フォルダ' | '入れ子フォルダ';
  hue: number;
  pages?: number;
  wide?: readonly number[];
  parent?: string;
};

export const works: Work[] = [
  { id: 'window', title: '北窓の観測記', subtitle: 'THE NORTH WINDOW', kind: 'CBZ', hue: 238, pages: 8, wide: [5] },
  { id: 'coast', title: '潮と地図', subtitle: 'TIDE ATLAS', kind: 'ZIP', hue: 171, pages: 7, wide: [4] },
  { id: 'train', title: '夜を渡る列車', subtitle: 'NIGHT LINE', kind: '漫画フォルダ', hue: 321, pages: 6, wide: [3] },
  { id: 'walk', title: '路地の採集帖', subtitle: 'ALLEY NOTES', kind: '画像フォルダ', hue: 27, pages: 6, wide: [2, 5] },
  { id: 'vault', title: '保管庫', subtitle: 'THE ARCHIVE', kind: '入れ子フォルダ', hue: 264 },
  { id: 'island', title: 'ひかりの島', subtitle: 'ISLAND LIGHT', kind: 'CBZ', hue: 195, pages: 7, wide: [5], parent: 'vault' },
  { id: 'cloud', title: '雲の標本', subtitle: 'CLOUD INDEX', kind: '画像フォルダ', hue: 287, pages: 6, wide: [2], parent: 'vault' },
];

export const isComic = (work: Work) => !!work.pages && work.kind !== '画像フォルダ';
export const isWide = (work: Work, page: number) => work.wide?.includes(page) ?? false;
export const pad = (page: number) => String(page).padStart(3, '0');

export function route(work?: Work, state: Record<string, string> = {}) {
  return work ? `?${new URLSearchParams({ item: work.id, ...state })}` : './';
}

export function panelsFor(work: Work, spread: boolean) {
  const panels: { pages: number[]; ratio: number }[] = [];
  const total = work.pages ?? 0;
  for (let page = 1; page <= total; page += 1) {
    const wide = isWide(work, page);
    const pair = spread && !wide && page < total && !isWide(work, page + 1);
    panels.push({ pages: pair ? [page, ++page] : [page], ratio: (wide || pair) ? 1.5 : .75 });
  }
  return panels;
}
