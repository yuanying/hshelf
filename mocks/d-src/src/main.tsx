import { createRoot } from 'react-dom/client';
import { Badge } from '@astryxdesign/core/Badge';
import { BreadcrumbItem, Breadcrumbs } from '@astryxdesign/core/Breadcrumbs';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid, GridSpan } from '@astryxdesign/core/Grid';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { Art } from './Art';
import { Reader } from './Reader';
import { isComic, isWide, pad, route, works, type Work } from './library';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './layout.css';

const params = new URLSearchParams(location.search);
const item = works.find(work => work.id === params.get('item'));
const folder = works.find(work => work.id === 'vault')!;
const page = Number(params.get('page'));
const badgeColors = { CBZ: 'purple', ZIP: 'cyan', 漫画フォルダ: 'green', 画像フォルダ: 'orange', 入れ子フォルダ: 'neutral' } as const;

function Kind({ work }: { work: Work }) {
  return <Badge label={work.kind} variant={badgeColors[work.kind]} />;
}

function Trail({ work }: { work: Work }) {
  return <Breadcrumbs variant="supporting" label="パンくず">
    <BreadcrumbItem href="./">本棚</BreadcrumbItem>
    {work.parent && <BreadcrumbItem href={route(folder)}>{folder.title}</BreadcrumbItem>}
    <BreadcrumbItem isCurrent>{work.title}</BreadcrumbItem>
  </Breadcrumbs>;
}

function Shelf({ current }: { current?: Work }) {
  const entries = works.filter(work => work.parent === current?.id);
  return <div className="library">
    <nav className="folders" aria-label="フォルダ">
      <VStack gap={0.5} className="folder-links">
        <Text type="label" color="secondary">コレクション</Text>
        <Button href="./" label="すべての項目" size="sm" variant={current ? 'ghost' : 'secondary'} aria-current={current ? undefined : 'page'} />
        <Button href={route(folder)} label="保管庫" size="sm" variant={current ? 'secondary' : 'ghost'} aria-current={current ? 'page' : undefined} />
      </VStack>
    </nav>
    <VStack gap={2} className="collection">
      {current && <Trail work={current} />}
      <HStack hAlign="between" vAlign="center" gap={2}>
        <Heading level={1}>{current?.title ?? '本棚'}</Heading>
        <Text type="supporting" color="secondary">{entries.length} 項目</Text>
      </HStack>
      <Grid columns={{ minWidth: 150, max: 5 }} gap={2}>
        {entries.map(work => <a className="work-link" key={work.id} href={route(work)}>
          <Card padding={2} height="100%">
            <VStack gap={1.5}>
              <div className="cover"><Art work={work} decorative /></div>
              <Text type="label" weight="semibold">{work.title}</Text>
              <HStack gap={1} vAlign="center" wrap="wrap">
                <Kind work={work} />
                <Text type="supporting" color="secondary">{work.pages ? `${work.pages} ページ` : `${works.filter(other => other.parent === work.id).length} 項目`}</Text>
              </HStack>
            </VStack>
          </Card>
        </a>)}
      </Grid>
    </VStack>
  </div>;
}

function Thumbnails({ work }: { work: Work }) {
  return <>
    <VStack className="thumb-heading" paddingInline={2} paddingBlock={1} gap={0.5}>
      <Trail work={work} />
      <HStack hAlign="between" vAlign="center" gap={1} wrap="wrap">
        <HStack vAlign="center" gap={2} wrap="wrap">
          <Heading level={1}>画像一覧</Heading>
          <Kind work={work} />
          <Text type="supporting" color="secondary">{work.pages} 枚</Text>
        </HStack>
        <Button href={route(work, { page: '1' })} label={isComic(work) ? '最初から読む' : '最初の画像を開く'} size="sm" />
      </HStack>
    </VStack>
    <div className="thumb-grid" aria-label="ページのサムネイル">
      <Grid columns={{ minWidth: 110, repeat: 'fit' }} gap={0.5}>
        {Array.from({ length: work.pages ?? 0 }, (_, index) => {
          const page = index + 1;
          const wide = isWide(work, page);
          return <GridSpan key={page} columns={wide ? 2 : 1}>
            <a className="thumb" href={route(work, { page: String(page) })} aria-label={`ページ ${pad(page)}${wide ? '、横長' : ''}`}>
              <Art work={work} page={page} decorative />
              {wide && <span className="wide-label" aria-hidden="true"><Badge label="横長" /></span>}
            </a>
          </GridSpan>;
        })}
      </Grid>
    </div>
  </>;
}

function App() {
  if (item?.pages && Number.isInteger(page) && page > 0 && page <= item.pages) {
    return <Reader work={item} start={page} search={params} />;
  }
  return <>
    <a className="skip" href="#main">本文へ</a>
    <HStack as="header" className="topbar" hAlign="between" vAlign="center" gap={1} paddingInline={2} wrap="wrap">
      <HStack gap={1} vAlign="center">
        <Button href="./" label="hshelf" variant="ghost" size="sm" />
        <Badge label="D / Astryx" variant="purple" />
      </HStack>
      <Button href="../" label="案の比較" size="sm" variant="ghost" />
    </HStack>
    <main id="main" tabIndex={-1}>{item?.pages ? <Thumbnails work={item} /> : <Shelf current={item} />}</main>
  </>;
}

createRoot(document.getElementById('root')!).render(<Theme theme={neutralTheme} mode="light"><App /></Theme>);
