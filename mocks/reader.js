function pageGroups(work, spread) {
  const groups = [];
  for (let page = 1; page <= work.pages; page += 1) {
    const pair = spread && page < work.pages && !work.wide.includes(page) && !work.wide.includes(page + 1);
    groups.push(pair ? [page, ++page] : [page]);
  }
  return groups;
}

async function reader(work, page, reading) {
  const comic = readable(work);
  const catalog = theme === 'catalog';
  const layoutPages = catalog ? (await import('./c/layout.mjs')).layoutPages : null;
  let start = 1;
  let atEnd = catalog && page === work.pages && params.get('end') === '1';
  const shelfLink = link(works.find(entry => entry.id === work.parent));
  const listLink = () => link(work, { from: page });
  const canSwitchMode = comic && !catalog;
  const orientation = matchMedia('(orientation: landscape)');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let rtl = !catalog && comic && params.get('dir') === 'rtl';
  let fit = comic && ['single', 'spread'].includes(params.get('mode')) ? params.get('mode') : 'auto';
  let scrolling = catalog || (comic && params.get('view') === 'scroll');
  let groups;
  let index;
  let gesture;
  let turn;
  let hideTimer;
  const switcher = document.querySelector('.switcher').outerHTML;
  main.classList.add('reader');
  main.innerHTML = `
    <section class="reader-stage" aria-label="ページ表示"></section>
    <header class="reader-overlay reader-top">
      <div class="reader-bar">
        <h1>${work.title}</h1>
        ${catalog ? `<a class="action secondary reader-back" data-page-list href="${listLink()}">← ページ一覧</a>` : ''}
        <a class="action secondary" href="${catalog ? shelfLink : link(work)}">${catalog ? '作品一覧' : '画像一覧'}</a>
        <button class="reader-button" type="button" id="fullscreen" hidden>フルスクリーン</button>
        ${switcher}
      </div>
      ${comic || catalog ? `<div class="reader-controls">
        ${canSwitchMode ? '<fieldset><legend>表示モード</legend><button type="button" id="flip">ページ切り替え</button><button type="button" id="scroll">横スクロール</button></fieldset>' : ''}
        <fieldset><legend>${catalog ? 'この本の綴じ方向' : '綴じ方向'}</legend><button type="button" id="ltr">左綴じ</button><button type="button" id="rtl">右綴じ</button></fieldset>
        ${catalog ? `${comic ? '<fieldset><legend>この本の見開き</legend><button type="button" id="shift">1ページずらす</button></fieldset>' : ''}<button class="reader-button" type="button" id="reading-settings">この本の読み方</button>` : '<fieldset id="fit"><legend>ページ配置</legend><button type="button" id="auto">自動</button><button type="button" id="single">1ページ</button><button type="button" id="spread">見開き</button></fieldset>'}
      </div>` : ''}
    </header>
    <footer class="reader-overlay reader-bottom">
      <div class="scrubber">
        <button class="reader-button" type="button" id="left">←</button>
        <label for="position">ページ位置</label><input type="range" id="position" name="position" min="1" max="${work.pages}">
        <output for="position" aria-live="polite"></output>
        <button class="reader-button" type="button" id="right">→</button>
      </div>
      <p class="reader-hint">中央をタップして操作を表示。左右の端や矢印キーでページ送り。ドラッグでも移動できます。</p>
    </footer>`;

  const $ = id => document.getElementById(id);
  const stage = main.querySelector('.reader-stage');
  const position = $('position');
  const current = main.querySelector('output');
  const edges = [$('left'), $('right')];
  const fullscreen = $('fullscreen');
  fullscreen.hidden = !document.fullscreenEnabled || typeof main.requestFullscreen !== 'function';

  function showControls(show, temporary = false) {
    clearTimeout(hideTimer);
    main.toggleAttribute('data-controls', show);
    if (show) main.removeAttribute('data-key-turn');
    if (show && temporary) hideTimer = setTimeout(() => {
      if (!catalog || !main.querySelector('.reader-overlay:hover')) showControls(false);
    }, 2200);
  }

  function dismissForKeyboard() {
    showControls(false);
    main.setAttribute('data-key-turn', '');
    if (document.activeElement?.closest('.reader-overlay')) main.focus({ preventScroll: true });
  }

  function updateStatus() {
    current.value = catalog
      ? `${(atEnd ? [page] : groups[index]).join('–')} / ${work.pages}`
      : `${groups[index].map(pad).join('–')} / ${pad(work.pages)}`;
    position.value = page;
    position.setAttribute('aria-valuetext', current.value);
    for (const [i, button] of edges.entries()) {
      const forwards = (i === 1) !== rtl;
      button.disabled = forwards ? index === groups.length - (catalog ? 0 : 1) : index === 0;
      button.setAttribute('aria-label', `${i === 0 ? '左' : '右'}へ送る（${forwards ? '次へ' : '前へ'}）`);
    }
    if (catalog) {
      scrollUnits()[groups.length].inert = !atEnd;
      for (const anchor of main.querySelectorAll('[data-page-list]')) anchor.href = listLink();
    }
    const url = link(work, { page, ...(!catalog && rtl ? { dir: 'rtl' } : {}), ...(atEnd ? { end: '1' } : {}), ...(!catalog && fit !== 'auto' ? { mode: fit } : {}), ...(scrolling && !catalog ? { view: 'scroll' } : {}) });
    if (location.search !== url) history.replaceState(null, '', url);
    syncSwitcher();
  }

  function arrangePages() {
    const spread = comic && (!scrolling || catalog) && (fit === 'spread' || (fit === 'auto' && orientation.matches));
    groups = pageGroups(work, spread);
    index = groups.findIndex(group => group.includes(page));
  }

  function groupArtwork(group) {
    const visual = rtl ? [...group].reverse() : group;
    return visual.map(number => artwork(work, number)).join('');
  }

  function renderPaged() {
    arrangePages();
    const frames = [-1, 0, 1].map(offset => {
      const group = groups[index + offset];
      if (!group) return '';
      const slot = rtl ? -offset : offset;
      return `<div class="page-frame ${group.length === 2 ? 'pair' : ''}" data-slot="${slot}" style="--slot:${slot}" ${offset ? 'aria-hidden="true"' : ''}>${groupArtwork(group)}</div>`;
    });
    stage.className = 'reader-stage paged';
    stage.innerHTML = `<div class="page-rail">${frames.join('')}</div>`;
  }

  function scrollUnits() {
    return catalog ? stage.firstElementChild.children : stage.children;
  }

  function scrollToPage() {
    const target = scrollUnits()[index];
    if (!target) return;
    const box = target.getBoundingClientRect();
    stage.scrollLeft += box.left + box.width / 2 - stage.clientWidth / 2;
  }

  function renderCatalog() {
    stage.className = 'reader-stage scrolling catalog-stage';
    stage.dir = rtl ? 'rtl' : 'ltr';
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const dimensions = Array.from({ length: work.pages }, (_, i) => ({ width: work.wide.includes(i + 1) ? 600 : 300, height: 400 }));
    const layout = layoutPages(dimensions, { width, height }, { direction: stage.dir, start, allowSpread: comic });
    groups = layout.stops.map(stop => stop.pages);
    index = atEnd ? groups.length : groups.findIndex(group => group.includes(page));
    const leading = (width - layout.stops[0].width) / 2;
    const offset = rtl ? width : leading;
    stage.innerHTML = `<div class="reader-strip" style="width:${width + leading + layout.width}px">
      ${layout.stops.map((stop, order) => `<div class="reader-unit" data-order="${order}" style="left:${offset + stop.x}px;width:${stop.width}px">
        ${stop.pages.map(number => {
          const image = layout.pages[number - 1];
          return `<div class="reader-sheet" data-page="${number}" style="left:${image.x - stop.x}px;width:${image.width}px;height:${image.height}px">${artwork(work, number)}</div>`;
        }).join('')}
      </div>`).join('')}
      <section class="reader-unit read-end" data-order="${groups.length}" style="left:${rtl ? 0 : leading + layout.width}px;width:${width}px" aria-label="読了">
        <div><h2>読了</h2><p>${work.title}</p>
        <a class="action" href="${listLink()}" data-page-list>ページ一覧に戻る</a>
        <a class="action secondary" href="${shelfLink}">本棚に戻る</a></div>
      </section>
    </div>`;
    scrollToPage();
  }

  function renderScroll() {
    if (catalog) { renderCatalog(); return; }
    arrangePages();
    const ratio = group => group.length === 2 || work.wide.includes(group[0]) ? 1.5 : .75;
    stage.className = 'reader-stage scrolling';
    stage.dir = rtl ? 'rtl' : 'ltr';
    stage.innerHTML = groups.map((group, order) =>
      `<div class="scroll-page ${group.length === 2 ? 'pair' : ''}" data-order="${order}" style="--ratio:${ratio(group)}">${groupArtwork(group)}</div>`
    ).join('');
    stage.style.setProperty('--first-ratio', ratio(groups[0]));
    stage.style.setProperty('--last-ratio', ratio(groups.at(-1)));
    scrollToPage();
  }

  function render() {
    if (reading) {
      const { direction, cover } = reading.resolve(work);
      rtl = direction.value === 'rtl';
      start = cover.value === 'paired' ? 2 : 1;
    }
    if (scrolling) renderScroll();
    else {
      stage.removeAttribute('dir');
      renderPaged();
    }
    if (comic || catalog) {
      const settings = [['ltr', !rtl], ['rtl', rtl]];
      if (catalog) {
        if (comic) settings.push(['shift', start === 2]);
      } else {
        $('fit').hidden = scrolling;
        settings.push(['auto', fit === 'auto'], ['single', fit === 'single'], ['spread', fit === 'spread']);
        if (canSwitchMode) settings.push(['flip', !scrolling], ['scroll', scrolling]);
      }
      for (const [id, active] of settings) {
        $(id).setAttribute('aria-pressed', String(active));
      }
    }
    updateStatus();
  }

  function finishTurn() {
    if (!turn) return;
    const { animation, next } = turn;
    turn = undefined;
    animation.cancel();
    goTo(next);
  }

  function goTo(next) {
    atEnd = false;
    page = next;
    if (scrolling) {
      index = groups.findIndex(group => group.includes(page));
      scrollToPage();
    } else renderPaged();
    updateStatus();
  }

  function move(step) {
    finishTurn();
    const nextIndex = index + step;
    const next = groups[nextIndex]?.[0];
    if (next) goTo(next);
    else if (catalog && !atEnd && nextIndex === groups.length) {
      atEnd = true;
      page = work.pages;
      index = nextIndex;
      scrollToPage();
      updateStatus();
    }
  }

  function offsetRail(offset) {
    stage.firstElementChild.style.transform = `translateX(${offset}px)`;
  }

  function endDrag(drag, event, canceled = false) {
    const dx = event.clientX - drag.x;
    const recent = drag.samples.find(sample => event.timeStamp - sample.time <= 110);
    const speed = recent ? (event.clientX - recent.x) / Math.max(1, event.timeStamp - recent.time) : 0;
    const step = (dx > 0) === rtl ? 1 : -1;
    const threshold = Math.max(48, Math.min(160, stage.clientWidth * .17));
    const enough = Math.abs(dx) >= threshold || (Math.abs(dx) >= 24 && Math.abs(speed) > .45 && Math.sign(speed) === Math.sign(dx));
    const target = !canceled && enough ? groups[index + step]?.[0] : undefined;
    if (reduceMotion.matches) {
      if (target) goTo(target);
      else offsetRail(0);
      return;
    }
    const end = target ? Math.sign(dx) * stage.clientWidth : 0;
    const animation = stage.firstElementChild.animate(
      [{ transform: `translateX(${drag.offset}px)` }, { transform: `translateX(${end}px)` }],
      { duration: target ? 220 : 160, easing: 'ease-out', fill: 'forwards' },
    );
    turn = { animation, next: target ?? page };
    animation.onfinish = finishTurn;
  }

  for (const [i, button] of edges.entries()) button.addEventListener('click', () => move((i === 1) !== rtl ? 1 : -1));
  position.addEventListener('input', () => {
    const next = Number(position.value);
    finishTurn();
    goTo(next);
  });
  if (reading) {
    $('reading-settings').addEventListener('click', () => {
      showControls(true);
      reading.open(work, render);
    });
    for (const direction of ['ltr', 'rtl']) $(direction).addEventListener('click', () => {
      reading.save(work, { direction });
      render();
    });
    $('shift')?.addEventListener('click', () => {
      reading.save(work, { cover: start === 1 ? 'paired' : 'alone' });
      render();
    });
  } else if (comic) {
    const controls = ['ltr', 'rtl', 'auto', 'single', 'spread', 'flip', 'scroll'];
    for (const id of controls) $(id).addEventListener('click', () => {
      finishTurn();
      if (id === 'ltr' || id === 'rtl') rtl = id === 'rtl';
      else if (id === 'flip' || id === 'scroll') scrolling = id === 'scroll';
      else fit = id;
      render();
    });
  }

  stage.addEventListener('pointerdown', event => {
    if (!event.isPrimary) {
      if (gesture) {
        gesture = undefined;
        if (!scrolling) offsetRail(0);
      }
      return;
    }
    if (event.button !== 0 || event.target.closest('a')) return;
    finishTurn();
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, left: stage.scrollLeft, offset: 0, dragged: false, samples: [{ x: event.clientX, time: event.timeStamp }] };
    if (!scrolling || event.pointerType === 'mouse') stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) {
      if (event.pointerType === 'mouse' && (!catalog || event.movementX || event.movementY)) showControls(true, true);
      return;
    }
    const dx = event.clientX - gesture.x;
    if (Math.hypot(dx, event.clientY - gesture.y) > 8) gesture.dragged = true;
    if (!gesture.dragged) return;
    showControls(false);
    if (scrolling) {
      if (event.pointerType === 'mouse') stage.scrollLeft = gesture.left - dx;
      return;
    }
    const step = (dx > 0) === rtl ? 1 : -1;
    gesture.offset = groups[index + step] ? dx : dx * .22;
    gesture.samples.push({ x: event.clientX, time: event.timeStamp });
    gesture.samples = gesture.samples.filter(sample => event.timeStamp - sample.time <= 110);
    offsetRail(gesture.offset);
  });
  stage.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const drag = gesture;
    gesture = undefined;
    if (drag.dragged) {
      if (!scrolling) endDrag(drag, event);
      return;
    }
    const fraction = event.clientX / stage.clientWidth;
    if (fraction > .25 && fraction < .75) showControls(!main.hasAttribute('data-controls'));
    else {
      showControls(false);
      move((fraction >= .75) !== rtl ? 1 : -1);
    }
  });
  stage.addEventListener('pointercancel', event => {
    if (gesture?.id !== event.pointerId) return;
    if (!scrolling && gesture.dragged) endDrag(gesture, event, true);
    gesture = undefined;
  });

  stage.addEventListener('scroll', () => {
    if (!scrolling) return;
    const center = stage.clientWidth / 2;
    const visible = Array.from(scrollUnits()).find(element => {
      const box = element.getBoundingClientRect();
      return box.left <= center && center < box.right;
    });
    const next = Number(visible?.dataset.order);
    if (Number.isInteger(next) && next !== index) {
      index = next;
      atEnd = catalog && index === groups.length;
      page = atEnd ? work.pages : groups[index][0];
      updateStatus();
    }
  });
  window.addEventListener('resize', () => {
    finishTurn();
    if (scrolling && !catalog) scrollToPage();
    else render();
  });

  async function toggleFullscreen() {
    if (fullscreen.hidden) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await main.requestFullscreen();
    } catch {
      fullscreen.hidden = true;
    }
  }
  fullscreen.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement ? 'フルスクリーンを終了' : 'フルスクリーン';
    if (catalog && !document.fullscreenElement) dismissForKeyboard();
  });
  document.addEventListener('keydown', event => {
    if ((catalog && main.querySelector('dialog[open]')) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key.toLowerCase() === 'f' && !event.repeat) { toggleFullscreen(); return; }
    if (event.key === 'Escape') {
      if (catalog) {
        dismissForKeyboard();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      } else if (!document.fullscreenElement) showControls(true);
      return;
    }
    if (catalog) {
      if (event.key === 'Tab') main.removeAttribute('data-key-turn');
      const step = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1, ' ': 1, PageDown: 1, PageUp: -1 }[event.key];
      if (typeof step !== 'number') return;
      event.preventDefault();
      event.stopPropagation();
      dismissForKeyboard();
      move(step);
      return;
    }
    if (event.target === position || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    move((event.key === 'ArrowRight') !== rtl ? 1 : -1);
  }, catalog);
  render();
}
