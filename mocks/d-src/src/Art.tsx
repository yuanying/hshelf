import { isWide, pad, type Work } from './library';

export function Art({ work, page, decorative = false }: { work: Work; page?: number; decorative?: boolean }) {
  const wide = page !== undefined && isWide(work, page);
  const w = wide ? 600 : 300;
  const h = 400;
  const ink = `hsl(${work.hue} 80% 87%)`;
  const label = page === undefined ? work.title : `合成ページ ${pad(page)}${wide ? '、横長' : ''}`;
  return <svg className="art" viewBox={`0 0 ${w} ${h}`} role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : label} aria-hidden={decorative || undefined}>
    <rect width={w} height={h} fill={`hsl(${work.hue} 36% 17%)`} />
    {work.pages ? <g fill="none" stroke={ink} transform={`translate(${w / 2} 199) rotate(${page === undefined ? 21 : page * 13})`}>
      <ellipse rx={w * .39} ry={92} opacity=".55" />
      <ellipse rx={w * .38} ry={57} opacity=".6" />
      <ellipse rx={w * .25} ry={102} opacity=".4" />
      <circle r={58} fill={`hsl(${work.hue} 62% 42%)`} stroke="none" />
      <circle r={45} strokeDasharray="2 4" opacity=".8" />
    </g> : <path fill="none" stroke={ink} strokeWidth="4" d="M70 145h65l17 19h76v92H70Z" />}
    <g fill={ink} fontFamily="ui-monospace, monospace">
      <text x={22} y={34} fontSize={12} letterSpacing={2}>{work.subtitle}</text>
      <text x={w - 22} y={374} textAnchor="end" fontSize={11} letterSpacing={2}>{wide ? 'WIDE FRAME' : 'SYNTHETIC'}</text>
    </g>
    {page !== undefined && <text x={w / 2} y={223} textAnchor="middle" fill="white" fontFamily="ui-monospace, monospace" fontSize={63} fontWeight={750}>{pad(page)}</text>}
  </svg>;
}
