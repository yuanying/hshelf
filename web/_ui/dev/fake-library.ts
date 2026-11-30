import type { Plugin } from "vite";
import { encodeLibraryPath, type Book, type Entry, type Page, type ReadingOverrides, type ReadingState, type Root, type Shelf } from "../src/api.ts";

// Everything here is synthetic: the names are invented and the images are generated SVG.

function item(path: string): Root {
  return { path, name: path.slice(path.lastIndexOf("/") + 1), cover: `/api/cover${encodeLibraryPath(path)}` };
}

type BookEntry = Extract<Entry, { pageCount: number }>;

const roots = ["/Comics", "/Doujin", "/Gallery", "/雑誌", "/画集", "/Scans"].map(item);
const atlas = { ...item("/Comics/北窓の観測記.cbz"), kind: "archive", pageCount: 72 } satisfies Entry;
const tide = { ...item("/Comics/潮と地図.zip"), kind: "archive", pageCount: 9 } satisfies Entry;
const train = { ...item("/Doujin/Night Train"), kind: "book-folder", pageCount: 7 } satisfies Entry;
const views = { ...item("/Gallery/Series #1/風景"), kind: "book-folder", pageCount: 6 } satisfies Entry;
const loose = { ...item("/Gallery/Series #1"), name: "このフォルダの画像", kind: "folder-images", pageCount: 12 } satisfies Entry;

// A crowded folder: 12 series folders and 188 books, with long names, missing covers and broken archives.
const heads = ["月面", "灯台", "霧笛", "硝子", "砂時計", "渡り鳥", "真夜中", "屋上", "水曜日", "金木犀", "回送列車", "古書店", "氷菓子", "風見鶏"];
const tails = ["の観測記", "航海日誌", "と七つの鍵", "探偵社", "のレシピ", "通信", "クロニクル", "の放課後", "図鑑", "は眠らない", "漂流記", "の地図", "ラジオ"];
const series = ["星屑郵便局", "猫と測量士", "Paper Lantern Club", "ゆきどけ食堂", "深海の図書委員", "Clockwork Orchard",
  "路面電車と午後", "七番街の魔法使い", "かもめ荘の人々", "Tin Robot Diaries", "夜明けのパン屋", "迷子の天文台"];
const crowdedPath = "/Comics/連載";
const crowded: Entry[] = series.map(name => ({ ...item(`${crowdedPath}/${name}`), kind: "folder" }));
const crowdedBooks: BookEntry[] = [];
for (let index = 0; index < 188; index++) {
  const title = heads[index % heads.length] + tails[(index * 5 + Math.floor(index / heads.length)) % tails.length];
  const volume = `第${String(1 + (index * 7) % 24).padStart(2, "0")}巻`;
  const extension = index % 4 === 1 ? "zip" : "cbz";
  const name = index % 23 === 7
    ? `【完全版】${title} 〜はじまりの港から最果ての駅まで〜 ${volume} (架空書房・再編集版) [${2001 + index % 24}-0${1 + index % 9}-1${index % 9}].${extension}`
    : `${title} ${volume}.${extension}`;
  const path = `${crowdedPath}/${name}`;
  if (index % 61 === 19) {
    crowded.push({ ...item(path), cover: null, kind: "archive", pageCount: 0, error: "unreadable" });
    continue;
  }
  const book: BookEntry = index % 17 === 5
    ? { ...item(path.replace(/\.\w+$/, "")), kind: "book-folder", pageCount: 12 + (index * 13) % 40 }
    : { ...item(path), kind: "archive", pageCount: 8 + (index * 37) % 214 };
  crowded.push(book);
  crowdedBooks.push(book);
}
const seriesBooks: BookEntry[] = Array.from({ length: 6 }, (_, index) => (
  { ...item(`${crowdedPath}/${series[0]}/${series[0]} ${index + 1}.cbz`), kind: "archive", pageCount: 180 + index * 4 }
));
const magazines: BookEntry[] = Array.from({ length: 9 }, (_, index) => (
  { ...item(`/雑誌/月刊うみねこ 2024年${index + 1}月号.zip`), kind: "archive", pageCount: 40 + index * 6 }
));

const folders: Record<string, Entry[]> = {
  "/Comics": [
    { ...item(crowdedPath), kind: "folder" },
    { ...item("/Comics/保管庫"), kind: "folder" },
    atlas,
    tide,
    { ...item("/Comics/破損した標本.zip"), cover: null, kind: "archive", pageCount: 0, error: "unreadable" },
  ],
  [crowdedPath]: crowded,
  [`${crowdedPath}/${series[0]}`]: seriesBooks,
  "/Comics/保管庫": [],
  "/Doujin": [train],
  "/Gallery": [{ ...item("/Gallery/Series #1"), kind: "folder" }],
  "/Gallery/Series #1": [loose, views],
  "/雑誌": magazines,
  "/画集": [],
  "/Scans": [],
};
for (const name of series.slice(1)) folders[`${crowdedPath}/${name}`] = [];

type Asset = { width: number; height: number; label: string; hue: number; style: "cover" | "page" };
const json = new Map<string, unknown>([["/api/roots", { roots }]]);
const assets = new Map<string, Asset>();

function hueOf(text: string) {
  let hue = 0;
  for (const char of text) hue = (hue * 31 + (char.codePointAt(0) ?? 0)) % 360;
  return hue;
}

let covers = 0;
for (const root of [...roots, ...Object.values(folders).flat()]) {
  covers++;
  // No cover at all for a few entries, and a landscape one now and then.
  if (!root.cover || root.path === "/Comics/保管庫" || root.path === "/画集" || covers % 29 === 0) continue;
  const wide = covers % 13 === 0;
  assets.set(root.cover, {
    width: wide ? 240 : 180, height: wide ? 180 : 240, label: [...root.name].slice(0, 2).join(""), hue: hueOf(root.name), style: "cover",
  });
}

for (const [path, entries] of Object.entries(folders)) {
  let prefix = "";
  const breadcrumbs = path.slice(1).split("/").map(name => ({ name, path: prefix += `/${name}` }));
  json.set(`/api/entries${encodeLibraryPath(path)}`, { path, breadcrumbs, entries } satisfies Shelf);
}

for (const info of [atlas, tide, train, views, loose, ...crowdedBooks, ...seriesBooks, ...magazines]) {
  const path = encodeLibraryPath(info.path);
  const query = info.kind === "folder-images" ? "?images=direct" : "";
  const pages = Array.from({ length: info.pageCount }, (_, index): Page => {
    const width = index % 9 === 4 ? 360 : 180;
    const height = 240;
    const image = `/api/pages${path}/${index}${query}`;
    const thumb = `/api/thumbs${path}/${index}${query}`;
    const base = { index, name: `p${index + 1}.png`, thumb };
    if (info === loose && index === 9) return { ...base, kind: "unreadable" };
    const asset: Asset = { width, height, label: String(index + 1).padStart(3, "0"), hue: hueOf(info.name) + index * 7, style: "page" };
    assets.set(image, asset);
    if (index !== 2) assets.set(thumb, asset);
    if (info === loose && index === 6) {
      return { ...base, name: "clip.mp4", kind: "video", width, height, image, video: `/api/videos${path}/${index}${query}` };
    }
    return { ...base, kind: "image", width, height, image };
  });
  json.set(`/api/books${path}${query}`, { path: info.path, title: info.name, pages } satisfies Book);
}

function escapeXml(text: string) {
  return text.replace(/[<>&"']/g, char => `&#${char.charCodeAt(0)};`);
}

function artwork({ width, height, label, hue, style }: Asset): string {
  const text = escapeXml(label);
  if (style === "cover") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="hsl(${hue}, 55%, 46%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360}, 60%, 22%)"/>
      </linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <circle cx="${width * .72}" cy="${height * .3}" r="${height * .22}" fill="hsl(${(hue + 180) % 360}, 70%, 78%)" opacity=".85"/>
      <path d="M0 ${height * .78} Q ${width * .3} ${height * .6} ${width * .6} ${height * .76} T ${width} ${height * .7} V ${height} H0Z" fill="#0006"/>
      <text x="10%" y="62%" fill="#fff" font-family="sans-serif" font-weight="700" font-size="${height * .19}">${text}</text>
    </svg>`;
  }
  const gutter = 8;
  const half = (width - gutter * 3) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
    <rect width="100%" height="100%" fill="#f4f1ea"/>
    <g fill="hsl(${hue % 360}, 22%, 78%)" stroke="#2b2b2b" stroke-width="1.5">
      <rect x="${gutter}" y="${gutter}" width="${width - gutter * 2}" height="${height * .34}"/>
      <rect x="${gutter}" y="${height * .34 + gutter * 2}" width="${half}" height="${height * .3}"/>
      <rect x="${gutter * 2 + half}" y="${height * .34 + gutter * 2}" width="${half}" height="${height * .3}" fill="hsl(${(hue + 40) % 360}, 25%, 66%)"/>
      <rect x="${gutter}" y="${height * .64 + gutter * 3}" width="${width - gutter * 2}" height="${height * .36 - gutter * 4}" fill="hsl(${(hue + 80) % 360}, 18%, 86%)"/>
    </g>
    <rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" fill="none" stroke="#8a8578"/>
    <text x="50%" y="${height * .2}" fill="#2b2b2b" font-family="monospace" font-size="30" text-anchor="middle" dominant-baseline="middle">${text}</text>
  </svg>`;
}

export function fakeLibrary(): Plugin {
  const overrides = new Map<string, ReadingOverrides>();
  const positions = new Map<string, NonNullable<ReadingState["position"]>>();

  function readSettings(path: string, query: string): ReadingState {
    const state: ReadingState = {
      effective: { direction: "ltr", coverAlone: true },
      source: { direction: null, coverAlone: null },
      own: overrides.get(path + query) ?? { direction: null, coverAlone: null },
      position: positions.get(path) ?? null,
    };
    let ancestor = "";
    const ancestors = path.slice(1).split("/").map(name => ancestor += `/${name}`);
    if (query) ancestors.push(path + query);
    for (const key of ancestors) {
      const value = overrides.get(key);
      if (value?.direction != null) {
        state.effective.direction = value.direction;
        state.source.direction = decodeURIComponent(key === path + query ? path : key);
      }
      if (value?.coverAlone != null) {
        state.effective.coverAlone = value.coverAlone;
        state.source.coverAlone = decodeURIComponent(key === path + query ? path : key);
      }
    }
    return state;
  }

  return {
    name: "hshelf-fake-library",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        if (!url.pathname.startsWith("/api/")) return next();
        const [, , endpoint, ...segments] = url.pathname.split("/");
        const path = `/${segments.join("/")}`;
        const query = url.search;
        const key = url.pathname + query;
        const regularBook = json.has(`/api/books${path}`);
        const directBook = json.has(`/api/books${path}?images=direct`) || (regularBook && !/\.(cbz|zip)$/i.test(path));
        const folder = json.has(`/api/entries${path}`);
        const reading = endpoint === "reading" && (query ? directBook : regularBook || folder);
        const position = endpoint === "position" && (regularBook || directBook);
        const send = (status: number, data: unknown) => {
          response.setHeader("Content-Type", "application/json");
          response.statusCode = status;
          response.end(JSON.stringify(data));
        };
        if ((reading || position) && request.method === "PUT") {
          try {
            let body = "";
            for await (const chunk of request) body += chunk;
            const patch = JSON.parse(body);
            if (position) {
              positions.set(path, { page: patch.page, updatedAt: new Date().toISOString() });
              response.statusCode = 204;
              response.end();
            } else {
              overrides.set(path + query, { ...readSettings(path, query).own, ...patch });
              send(200, readSettings(path, query));
            }
          } catch {
            send(400, { error: "invalid_body" });
          }
          return;
        }
        if (reading && request.method === "GET") return send(200, readSettings(path, query));
        if (request.method !== "GET") return send(404, { error: "not_found" });
        const asset = assets.get(key);
        if (asset) {
          response.setHeader("Content-Type", "image/svg+xml");
          response.end(artwork(asset));
          return;
        }
        send(json.has(key) ? 200 : 404, json.get(key) ?? { error: "not_found" });
      });
    },
  };
}
