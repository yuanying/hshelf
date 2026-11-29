const works = [
  { id: 'window', title: '北窓の観測記', label: 'THE NORTH WINDOW', type: 'CBZ', hue: 230, pages: 8, wide: [5] },
  { id: 'coast', title: '潮と地図', label: 'TIDE ATLAS', type: 'ZIP', hue: 167, pages: 7, wide: [4] },
  { id: 'train', title: '夜を渡る列車', label: 'NIGHT LINE', type: '漫画フォルダ', hue: 338, pages: 6, wide: [3] },
  { id: 'walk', title: '路地の採集帖', label: 'ALLEY NOTES', type: '画像フォルダ', hue: 32, pages: 6, wide: [2, 5] },
  { id: 'vault', title: '保管庫', label: 'THE ARCHIVE', type: '入れ子フォルダ', hue: 259 },
  { id: 'island', title: 'ひかりの島', label: 'ISLAND LIGHT', type: 'CBZ', hue: 195, pages: 7, wide: [5], parent: 'vault' },
  { id: 'cloud', title: '雲の標本', label: 'CLOUD INDEX', type: '画像フォルダ', hue: 287, pages: 6, wide: [2], parent: 'vault' },
];

const main = document.querySelector('main');
const theme = document.body.className;
const params = new URLSearchParams(location.search);
const roots = [
  { id: 'comics', title: 'Comics' },
  { id: 'doujin', title: 'Doujin' },
  { id: 'gallery', title: 'Gallery' },
];
if (theme === 'catalog') {
  const parents = { window: 'comics', coast: 'comics', train: 'shorts', walk: 'gallery', vault: 'comics', island: 'anthology', cloud: 'sketches' };
  for (const work of works) work.parent = parents[work.id];
  works.push(...roots,
    { id: 'anthology', title: '短編集', label: 'COLLECTED STORIES', type: '入れ子フォルダ', hue: 222, parent: 'vault' },
    { id: 'events', title: 'イベント別', label: 'EVENTS', type: '入れ子フォルダ', hue: 320, parent: 'doujin' },
    { id: 'shorts', title: '短編まとめ', label: 'SHORT COMICS', type: '入れ子フォルダ', hue: 285, parent: 'events' },
    { id: 'sketches', title: 'スケッチ', label: 'SKETCHES', type: '入れ子フォルダ', hue: 155, parent: 'gallery' },
  );
}
const item = works.find(work => work.id === params.get('item')) ?? (theme === 'catalog' ? roots[0] : undefined);
const trail = [];
for (let node = item; node; node = works.find(work => work.id === node.parent)) trail.unshift(node);
const pad = number => String(number).padStart(3, '0');
const readable = work => work.pages && work.type !== '画像フォルダ';

function link(work, state = {}) {
  return work ? `?${new URLSearchParams({ item: work.id, ...state })}` : './';
}

function badge(work) {
  return `<span class="badge ${readable(work) ? 'book-type' : 'folder-type'}">${work.type}</span>`;
}

function artwork(work, page) {
  const wide = work.wide?.includes(page);
  return `<div class="art ${page ? 'page-art' : 'cover-art'} ${wide ? 'wide' : ''} ${!work.pages ? 'folder-art' : ''}" style="--hue:${work.hue};--angle:${page ? page * 19 : work.hue % 60}deg" ${page ? `role="img" aria-label="合成ページ ${pad(page)}${wide ? '、横長' : ''}"` : 'aria-hidden="true"'}>
    <span class="art-orbit"></span><span class="art-label">${work.label}</span>
    <strong class="${page ? 'page-number' : 'cover-title'}">${page ? pad(page) : work.title}</strong>
    <span class="art-foot">${page ? (wide ? 'WIDE PAGE' : 'SYNTHETIC PAGE') : 'HSHELF / MOCK EDITION'}</span>
  </div>`;
}

function breadcrumb() {
  return `<nav class="crumb" aria-label="パンくず">
    ${theme === 'catalog' ? '' : item ? '<a href="./">本棚</a>' : '<span aria-current="page">本棚</span>'}
    ${trail.map((node, index) => `${index || theme !== 'catalog' ? '<span aria-hidden="true">/</span>' : ''}${node === item ? `<span aria-current="page">${node.title}</span>` : `<a href="${link(node)}">${node.title}</a>`}`).join('')}
  </nav>`;
}

function shelf() {
  const entries = works.filter(work => work.parent === item?.id);
  const spotlight = !item && theme === 'night' ? works[0] : null;
  const catalog = theme === 'catalog';
  const cards = entries.map(work => `<li><a class="tile" href="${link(work)}">
    ${artwork(work)}
    <span class="tile-info"><strong>${work.title}</strong><span class="tile-meta">${badge(work)} <span>${work.pages ? `${work.pages} ページ` : `${works.filter(child => child.parent === work.id).length} 項目`}</span></span></span>
  </a>${catalog ? `<button class="action secondary" data-reading="${work.id}" aria-label="${work.title}の読み方">読み方</button>` : ''}</li>`).join('');
  const sidebar = theme === 'catalog' ? `<nav class="shelf-sidebar" aria-label="ルート">
    <p class="eyebrow">LIBRARY ROOTS</p>
    ${roots.map(root => `<a href="${link(root)}"${root === trail[0] ? ' aria-current="location"' : ''}>${root.title}</a>`).join('')}
  </nav>` : '';
  return `${breadcrumb()}
  <div class="shelf-layout">${sidebar}<section>
    <header class="shelf-heading">
      <div><p class="eyebrow">${theme === 'night' ? 'THE READING ROOM' : theme === 'day' ? 'THE BOOKSHELF' : 'LIBRARY INDEX'}</p><h1>${item?.title ?? '本棚'}</h1></div>
      ${catalog ? `<button class="action secondary" data-reading="${item.id}">このフォルダ以下の読み方</button>` : ''}
      ${spotlight ? `<a class="action" href="${link(spotlight, { page: 1 })}">${spotlight.title}を読む <span aria-hidden="true">↗</span></a>` : ''}
    </header>
    <div class="grid-head"><h2>${item ? 'フォルダの中身' : 'コレクション'}</h2><span>${entries.length} 項目</span></div>
    <ul class="shelf-grid">${cards}</ul>
  </section></div>`;
}

function thumbs() {
  main.classList.add('thumb-view');
  const catalog = theme === 'catalog';
  const previous = catalog ? Number(params.get('from')) : 0;
  return `<div class="thumb-head">${breadcrumb()}
    <header class="view-head">
      <div><p class="eyebrow">${item.title}</p><h1>${catalog ? 'ページ一覧' : '画像一覧'}</h1>
      <p>${badge(item)} <span>${item.pages} ${readable(item) ? 'ページ' : '枚'}</span></p></div>
      <div class="thumb-actions">
        ${catalog ? `<a class="action secondary" href="${link(trail.at(-2))}">作品一覧</a>
        <button class="action secondary" data-reading="${item.id}">この本の読み方</button>` : ''}
        <a class="action" href="${link(item, { page: 1 })}">${readable(item) ? '最初から読む' : '最初の画像を拡大'} <span aria-hidden="true">↗</span></a>
      </div>
    </header>
  </div>
  <ol class="thumb-grid">${Array.from({ length: item.pages }, (_, index) => {
    const page = index + 1;
    const wide = item.wide.includes(page);
    return `<li class="${wide ? 'thumb-wide' : ''}">
      <a class="thumb" href="${link(item, { page })}" aria-label="ページ ${pad(page)}${wide ? '、横長' : ''}"${previous === page ? ' aria-current="true"' : ''}>
        ${artwork(item, page)}
        ${previous === page ? '<span class="thumb-caption">直前のページ</span>' : wide ? '<span class="thumb-caption" aria-hidden="true">横長</span>' : ''}
      </a>
    </li>`;
  }).join('')}</ol>`;
}

function syncSwitcher() {
  for (const anchor of document.querySelectorAll('.switcher a:not(:last-child)')) {
    const url = new URL(anchor.href);
    url.search = location.search;
    anchor.href = url.href;
  }
}

async function init() {
  const reading = theme === 'catalog' ? (await import('./c/reading.mjs')).createReadingSettings(main, works) : null;
  const page = Number(params.get('page'));
  if (item?.pages && Number.isInteger(page) && page >= 1 && page <= item.pages) {
    await reader(item, page, reading);
  } else {
    main.innerHTML = item?.pages ? thumbs() : shelf();
    const previous = main.querySelector('.thumb[aria-current]');
    if (previous) requestAnimationFrame(() => previous.scrollIntoView({ block: 'center' }));
    if (reading) {
      for (const button of main.querySelectorAll('[data-reading]')) {
        button.addEventListener('click', () => reading.open(works.find(work => work.id === button.dataset.reading)));
      }
    }
    syncSwitcher();
  }
  if (item) document.title = `${item.title} | ${document.title}`;
}
init();
