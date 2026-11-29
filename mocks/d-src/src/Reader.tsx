import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Slider } from '@astryxdesign/core/Slider';
import { Text } from '@astryxdesign/core/Text';
import { Art } from './Art';
import { isComic, pad, panelsFor, route, type Work } from './library';

const landscapeQuery = '(orientation: landscape)';
type Drag = { pointer: number; x: number; y: number; scroll: number; moved: boolean };

function center(stage: HTMLElement, index: number) {
  const view = stage.getBoundingClientRect();
  const item = stage.children[index]?.getBoundingClientRect();
  if (item) stage.scrollLeft += item.left + item.width / 2 - (view.left + view.width / 2);
}

export function Reader({ work, start, search }: { work: Work; start: number; search: URLSearchParams }) {
  const comic = isComic(work);
  const [rtl, setRtl] = useState(comic && search.get('dir') === 'rtl');
  const [fit, setFit] = useState(search.get('mode') === 'spread' ? 'spread' : search.get('mode') === 'single' ? 'single' : 'auto');
  const [landscape, setLandscape] = useState(() => matchMedia(landscapeQuery).matches);
  const [page, setPage] = useState(start);
  const current = useRef(start);
  const [controls, setControls] = useState(false);
  const [keyDismissed, setKeyDismissed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(() => !!document.fullscreenEnabled && typeof HTMLElement.prototype.requestFullscreen === 'function');
  const reader = useRef<HTMLElement>(null);
  const stage = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);
  const timer = useRef<number>(0);
  const spread = comic && (fit === 'spread' || (fit === 'auto' && landscape));
  const panels = useMemo(() => panelsFor(work, spread), [work, spread]);
  const indexOf = (number: number) => panels.findIndex(panel => panel.pages.includes(number));
  const index = indexOf(page);
  const status = `${panels[index].pages.map(pad).join('–')} / ${pad(work.pages!)}`;

  function select(number: number) {
    current.current = number;
    setPage(number);
  }
  function go(number: number) {
    if (!stage.current) return;
    select(number);
    center(stage.current, indexOf(number));
  }
  function move(step: number) {
    const next = panels[indexOf(current.current) + step];
    if (next) go(next.pages[0]);
  }
  function trackCenter() {
    const area = stage.current!;
    const view = area.getBoundingClientRect();
    const middle = view.left + view.width / 2;
    const visible = Array.from(area.children).findIndex(item => {
      const box = item.getBoundingClientRect();
      return box.left <= middle && middle < box.right;
    });
    if (visible !== -1 && visible !== indexOf(current.current)) select(panels[visible].pages[0]);
  }

  function show(showing: boolean, temporary = false) {
    clearTimeout(timer.current);
    setControls(showing);
    if (showing) setKeyDismissed(false);
    if (showing && temporary) timer.current = window.setTimeout(() => setControls(false), 2200);
  }
  function dismissForKeyboard() {
    show(false);
    setKeyDismissed(true);
    if (document.activeElement?.closest('.reader-overlay')) reader.current?.focus({ preventScroll: true });
  }
  function changeSetting(change: () => void) {
    const focus = document.activeElement;
    if (focus instanceof HTMLElement && !focus.matches(':focus-visible')) focus.blur();
    change();
  }

  function begin(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary) { drag.current = null; return; }
    if (event.button !== 0) return;
    const area = event.currentTarget;
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, scroll: area.scrollLeft, moved: false };
    if (event.pointerType === 'mouse') area.setPointerCapture(event.pointerId);
  }
  function follow(event: PointerEvent<HTMLElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.pointer !== event.pointerId) {
      if (event.pointerType === 'mouse') show(true, true);
      return;
    }
    const dx = event.clientX - gesture.x;
    gesture.moved ||= Math.hypot(dx, event.clientY - gesture.y) > 7;
    if (!gesture.moved) return;
    show(false);
    if (event.pointerType === 'mouse') event.currentTarget.scrollLeft = gesture.scroll - dx;
  }
  function end(event: PointerEvent<HTMLElement>) {
    const gesture = drag.current;
    if (gesture?.pointer !== event.pointerId) return;
    drag.current = null;
    if (gesture.moved) return;
    const view = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - view.left) / view.width;
    if (fraction > .25 && fraction < .75) show(!controls);
    else { show(false); move((fraction >= .75) !== rtl ? 1 : -1); }
  }

  async function toggleFullscreen() {
    if (!canFullscreen) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await reader.current?.requestFullscreen();
    } catch {
      setCanFullscreen(false);
    }
  }

  useEffect(() => {
    const orientation = matchMedia(landscapeQuery);
    const rotate = () => setLandscape(orientation.matches);
    const fullscreenChanged = () => setFullscreen(!!document.fullscreenElement);
    orientation.addEventListener('change', rotate);
    document.addEventListener('fullscreenchange', fullscreenChanged);
    return () => {
      orientation.removeEventListener('change', rotate);
      document.removeEventListener('fullscreenchange', fullscreenChanged);
      clearTimeout(timer.current);
    };
  }, []);

  useLayoutEffect(() => {
    const area = stage.current!;
    const recenter = () => center(area, indexOf(current.current));
    recenter();
    const resize = new ResizeObserver(recenter);
    resize.observe(area);
    return () => resize.disconnect();
  }, [panels, rtl]);

  useEffect(() => {
    const url = route(work, { page: String(page), ...(rtl ? { dir: 'rtl' } : {}), ...(fit !== 'auto' ? { mode: fit } : {}) });
    if (location.search !== url) history.replaceState(null, '', url);
  }, [page, rtl, fit, work]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key.toLowerCase() === 'f' && !event.repeat) { void toggleFullscreen(); return; }
      if (event.key === 'Escape' && !document.fullscreenElement) { dismissForKeyboard(); return; }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.target instanceof Element && event.target.closest('[role="radiogroup"]')) return;
      if (event.target instanceof Element && event.target.closest('[role="slider"]')) {
        requestAnimationFrame(dismissForKeyboard);
        return;
      }
      event.preventDefault();
      dismissForKeyboard();
      move((event.key === 'ArrowRight') !== rtl ? 1 : -1);
    }
    document.addEventListener('keydown', handleKey, true);
    return () => document.removeEventListener('keydown', handleKey, true);
  });

  const edgeStyles = { '--first-ratio': panels[0].ratio, '--last-ratio': panels.at(-1)!.ratio } as CSSProperties;
  function edge(side: 'left' | 'right') {
    const forwards = (side === 'right') !== rtl;
    const glyph = side === 'right' ? '→' : '←';
    return <Button size="sm" label={`${side === 'right' ? '右' : '左'}へ送る（${forwards ? '次へ' : '前へ'}）`} isDisabled={forwards ? index === panels.length - 1 : index === 0} onClick={() => move(forwards ? 1 : -1)}>{glyph}</Button>;
  }

  return <main className="reader" ref={reader} tabIndex={-1} data-controls={controls || undefined} data-key-dismissed={keyDismissed || undefined}>
    <section className="reader-stage" ref={stage} aria-label="ページ表示" dir={rtl ? 'rtl' : 'ltr'} style={edgeStyles}
      onScroll={trackCenter} onPointerDown={begin} onPointerMove={follow} onPointerUp={end} onPointerCancel={() => { drag.current = null; }}>
      {panels.map(panel => <div className="reader-spread" key={panel.pages[0]} style={{ '--ratio': panel.ratio } as CSSProperties}>
        {(rtl ? [...panel.pages].reverse() : panel.pages).map(number => <Art key={number} work={work} page={number} />)}
      </div>)}
    </section>
    <header className="reader-overlay reader-top">
      <HStack gap={1} vAlign="center" wrap="wrap">
        <Heading level={1} accessibilityLevel={1} className="reader-title">{work.title}</Heading>
        <Button href={route(work)} label="画像一覧" size="sm" />
        {canFullscreen && <Button label={fullscreen ? 'フルスクリーンを終了' : 'フルスクリーン'} size="sm" variant="ghost" onClick={toggleFullscreen} />}
        <Button href="../" label="案の比較" size="sm" variant="ghost" />
      </HStack>
      {comic && <HStack gap={2} vAlign="center" wrap="wrap" paddingBlockStart={1}>
        <SegmentedControl label="綴じ方向" value={rtl ? 'rtl' : 'ltr'} onChange={value => changeSetting(() => setRtl(value === 'rtl'))} size="md">
          <SegmentedControlItem value="ltr" label="左綴じ" />
          <SegmentedControlItem value="rtl" label="右綴じ" />
        </SegmentedControl>
        <SegmentedControl label="ページ配置" value={fit} onChange={value => changeSetting(() => setFit(value))} size="md">
          <SegmentedControlItem value="auto" label="自動" />
          <SegmentedControlItem value="single" label="1ページ" />
          <SegmentedControlItem value="spread" label="見開き" />
        </SegmentedControl>
      </HStack>}
    </header>
    <footer className="reader-overlay reader-bottom">
      <HStack gap={2} vAlign="center">
        {edge('left')}
        <div className="position"><Slider label="ページ位置" value={page} min={1} max={work.pages!} onChange={go} valueDisplay="none" isLabelHidden /></div>
        <output aria-live="polite">{status}</output>
        {edge('right')}
      </HStack>
      <div className="reader-hint"><Text type="supporting" color="secondary">中央をタップして操作を表示。ドラッグ、左右キー、画面端でページ送り。</Text></div>
    </footer>
  </main>;
}
