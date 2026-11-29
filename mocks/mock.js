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
const item = works.find(work => work.id === params.get('item'));
const parent = works.find(work => work.id === item?.parent);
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
  return `<div class="art ${page ? 'page-art' : 'cover-art'} ${wide ? 'wide' : ''} ${work.id === 'vault' ? 'folder-art' : ''}" style="--hue:${work.hue};--angle:${page ? page * 19 : work.hue % 60}deg" ${page ? `role="img" aria-label="合成ページ ${pad(page)}${wide ? '、横長' : ''}"` : 'aria-hidden="true"'}>
    <span class="art-orbit"></span><span class="art-label">${work.label}</span>
    <strong class="${page ? 'page-number' : 'cover-title'}">${page ? pad(page) : work.title}</strong>
    <span class="art-foot">${page ? (wide ? 'WIDE PAGE' : 'SYNTHETIC PAGE') : 'HSHELF / MOCK EDITION'}</span>
  </div>`;
}

function breadcrumb(section) {
  return `<nav class="crumb" aria-label="パンくず">
    ${item ? '<a href="./">本棚</a>' : '<span aria-current="page">本棚</span>'}
    ${parent ? `<span aria-hidden="true">/</span><a href="${link(parent)}">${parent.title}</a>` : ''}
    ${item && section === 'reader' ? `<span aria-hidden="true">/</span><a href="${link(item)}">${item.title}</a><span aria-hidden="true">/</span><span aria-current="page">${readable(item) ? 'リーダー' : '拡大表示'}</span>` : ''}
    ${item && section !== 'reader' ? `<span aria-hidden="true">/</span><span aria-current="page">${item.title}</span>` : ''}
  </nav>`;
}

function shelf() {
  const entries = works.filter(work => work.parent === item?.id);
  const spotlight = !item && theme === 'night' ? works[0] : null;
  const cards = entries.map(work => `<li><a class="tile" href="${link(work)}">
    ${artwork(work)}
    <span class="tile-info"><strong>${work.title}</strong><span class="tile-meta">${badge(work)} <span>${work.pages ? `${work.pages} ページ` : '2 項目'}</span></span></span>
  </a></li>`).join('');
  const sidebar = theme === 'catalog' ? `<aside class="shelf-sidebar" aria-label="本棚ナビゲーション">
    <p class="eyebrow">COLLECTIONS</p>
    <a href="./"${item ? '' : ' aria-current="page"'}>すべての項目</a>
    <a href="${link(works[4])}"${item ? ' aria-current="page"' : ''}>保管庫</a>
  </aside>` : '';
  return `${breadcrumb('shelf')}
  <div class="shelf-layout">${sidebar}<section>
    ${spotlight ? `<section class="feature" aria-labelledby="shelf-title">
      <div><p class="eyebrow">THE READING ROOM / 01</p><h1 id="shelf-title">本棚</h1>
      <p>観測記の1ページ目から、夜の読書を始める。</p>
      <a class="action" href="${link(spotlight, { page: 1 })}">${spotlight.title}を読む <span aria-hidden="true">↗</span></a></div>
      <div class="feature-cover">${artwork(spotlight)}</div>
    </section>` : `<p class="eyebrow">${theme === 'day' ? 'THE BOOKSHELF' : 'LIBRARY INDEX'}</p><h1>${item?.title ?? '本棚'}</h1>`}
    <div class="grid-head"><h2>${item ? 'フォルダの中身' : 'コレクション'}</h2><span>${entries.length} 項目</span></div>
    <ul class="shelf-grid">${cards}</ul>
  </section></div>`;
}

function thumbs() {
  return `${breadcrumb('thumbs')}
    <header class="view-head">
      <div><p class="eyebrow">${readable(item) ? 'PAGE INDEX' : 'PHOTO INDEX'}</p><h1>${item.title}</h1>
      <p>${badge(item)} <span>${item.pages} ${readable(item) ? 'ページ' : '枚'}</span></p></div>
      <a class="action" href="${link(item, { page: 1 })}">${readable(item) ? '最初から読む' : '最初の画像を拡大'} <span aria-hidden="true">↗</span></a>
    </header>
    <div class="grid-head"><h2>画像一覧</h2><span>横長ページにはラベルを表示</span></div>
    <ol class="thumb-grid">${Array.from({ length: item.pages }, (_, index) => {
      const page = index + 1;
      return `<li><a class="thumb" href="${link(item, { page })}" aria-label="ページ ${pad(page)}${item.wide.includes(page) ? '、横長' : ''}">
        <div class="thumb-frame">${artwork(item, page)}</div>
        <span class="thumb-caption"><span>${pad(page)}</span>${item.wide.includes(page) ? '<span class="badge">横長</span>' : ''}</span>
      </a></li>`;
    }).join('')}</ol>`;
}

function pageGroups(work, spread) {
  const groups = [];
  for (let page = 1; page <= work.pages; page += 1) {
    const pair = spread && page < work.pages && !work.wide.includes(page) && !work.wide.includes(page + 1);
    groups.push(pair ? [page, ++page] : [page]);
  }
  return groups;
}

function reader(page) {
  const comic = readable(item);
  let rtl = comic && params.get('dir') === 'rtl';
  let spread = comic && params.get('mode') === 'spread';
  main.classList.add('reader');
  main.innerHTML = `${breadcrumb('reader')}
    <header class="view-head reader-head">
      <div><p class="eyebrow">${comic ? 'READER' : 'IMAGE VIEWER'}</p><h1>${item.title}</h1></div>
      <a class="action secondary" href="${link(item)}"><span aria-hidden="true">▦</span> 画像一覧</a>
    </header>
    <div class="reader-controls">
      ${comic ? `<fieldset><legend>ページをめくる向き</legend><button type="button" id="ltr">左綴じ</button><button type="button" id="rtl">右綴じ</button></fieldset>
      <fieldset><legend>表示形式</legend><button type="button" id="single">1ページ</button><button type="button" id="spread">見開き</button></fieldset>` : ''}
      <p id="reader-hint" class="reader-hint">左右キー、または表示左右のボタンでページを送る</p>
    </div>
    <section class="reader-stage" aria-label="ページ表示" aria-describedby="reader-hint">
      <button type="button" id="left" class="edge"><span aria-hidden="true">←</span><small></small></button>
      <div id="pages" class="pages"></div>
      <button type="button" id="right" class="edge"><span aria-hidden="true">→</span><small></small></button>
    </section>
    <div class="scrubber">
      <label for="position">ページ位置</label><input type="range" id="position" name="position" min="1" max="${item.pages}">
      <output for="position" aria-live="polite"></output>
    </div>`;

  const position = document.querySelector('#position');
  const current = main.querySelector('output');
  const pages = document.querySelector('#pages');
  const left = document.querySelector('#left');
  const right = document.querySelector('#right');
  let groups;
  let index;

  function render() {
    groups = pageGroups(item, spread);
    index = groups.findIndex(group => group.includes(page));
    const group = groups[index];
    const visual = rtl ? [...group].reverse() : group;
    const landscape = group.length === 1 && item.wide.includes(group[0]);
    pages.innerHTML = visual.map(number => artwork(item, number)).join('');
    pages.className = `pages ${landscape ? 'landscape' : group.length === 2 ? 'pair' : 'single'}`;
    current.value = `${group.map(pad).join('–')} / ${pad(item.pages)}`;
    position.value = page;
    position.setAttribute('aria-valuetext', current.value);
    for (const [button, side, forwards] of [[left, '左', rtl], [right, '右', !rtl]]) {
      const verb = forwards ? '次へ' : '前へ';
      button.disabled = forwards ? index === groups.length - 1 : index === 0;
      button.setAttribute('aria-label', `${side}へ送る（${verb}）`);
      button.querySelector('small').textContent = verb;
    }
    if (comic) {
      for (const [id, active] of [['ltr', !rtl], ['rtl', rtl], ['single', !spread], ['spread', spread]]) {
        document.getElementById(id).setAttribute('aria-pressed', String(active));
      }
    }
    const url = link(item, { page, ...(rtl ? { dir: 'rtl' } : {}), ...(spread ? { mode: 'spread' } : {}) });
    history.replaceState(null, '', url);
    syncSwitcher();
  }

  function move(step) {
    const next = groups[index + step];
    if (!next) return;
    page = next[0];
    render();
  }

  left.addEventListener('click', () => move(rtl ? 1 : -1));
  right.addEventListener('click', () => move(rtl ? -1 : 1));
  position.addEventListener('input', () => { page = Number(position.value); render(); });
  if (comic) {
    for (const id of ['ltr', 'rtl', 'single', 'spread']) {
      document.getElementById(id).addEventListener('click', () => {
        if (id === 'ltr' || id === 'rtl') rtl = id === 'rtl';
        else spread = id === 'spread';
        render();
      });
    }
  }
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target === position) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move((event.key === 'ArrowRight') !== rtl ? 1 : -1);
  });
  render();
}

function syncSwitcher() {
  for (const anchor of document.querySelectorAll('.switcher a:not(:last-child)')) {
    const url = new URL(anchor.href);
    url.search = location.search;
    anchor.href = url.href;
  }
}

const page = Number(params.get('page'));
if (item?.pages && Number.isInteger(page) && page >= 1 && page <= item.pages) reader(page);
else {
  main.innerHTML = item?.pages ? thumbs() : shelf();
  syncSwitcher();
}
if (item) document.title = `${item.title} | ${document.title}`;
