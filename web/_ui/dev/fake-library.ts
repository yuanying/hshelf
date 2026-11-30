import type { Plugin } from "vite";
import { encodeLibraryPath, type Book, type Entry, type ReadingOverrides, type ReadingState, type Root, type Shelf } from "../src/api.ts";

function item(path: string): Root {
  return { path, name: path.slice(path.lastIndexOf("/") + 1), cover: `/api/cover${encodeLibraryPath(path)}` };
}

const roots = [...["/Comics", "/Doujin", "/Gallery"].map(item), { ...item("/Scrapbook 切り抜き帳"), cover: null }];
const atlas = { ...item("/Comics/北窓の観測記.cbz"), kind: "archive", pageCount: 72 } satisfies Entry;
const tide = { ...item("/Comics/潮と地図.zip"), kind: "archive", pageCount: 9 } satisfies Entry;
const train = { ...item("/Doujin/Night Train"), kind: "book-folder", pageCount: 7 } satisfies Entry;
const views = { ...item("/Gallery/Series #1/風景"), kind: "book-folder", pageCount: 6 } satisfies Entry;
const loose = { ...item("/Gallery/Series #1"), name: "このフォルダの画像", kind: "folder-images", pageCount: 12 } satisfies Entry;

// 1 フォルダに数百冊が並ぶ場合を見るための架空の本。名前の長さ・表紙の縦横比・表紙の有無・開けないものを混ぜる。
const first = ["灰色の", "遠い", "白い", "夜明けの", "小さな", "静かな", "錆びた", "真昼の", "Paper ", "Quiet ", "雨の日の", "最後の"];
const second = ["灯台守", "測量士", "郵便船", "天文台", "図書係", "Lanterns", "渡り鳥", "時計塔", "Harbor", "植物園", "鉄道員"];
const generated: Entry[] = Array.from({ length: 200 }, (_, index) => {
  const series = first[index % first.length] + second[Math.floor(index / first.length) % second.length];
  const volume = String(1 + Math.floor(index / 24)).padStart(2, "0");
  const long = index % 29 === 7 ? " — 遠い海辺の町で暮らす二人の、十二か月にわたる往復書簡と観測の記録" : "";
  const name = `${series}${long} 第${volume}巻.${index % 3 === 0 ? "cbz" : "zip"}`;
  const base = item(`/Comics/${name}`);
  if (index % 53 === 17) return { ...base, cover: null, kind: "archive", pageCount: 0, error: "unreadable" };
  return { ...base, cover: index % 11 === 5 ? null : base.cover, kind: "archive", pageCount: 12 + (index * 37) % 180 };
});
const subfolders = ["保管庫", "連載中", "完結済み", "短編・読み切り", "画集とラフ", "Imports 2024"]
  .map(name => ({ ...item(`/Comics/${name}`), kind: "folder" } satisfies Entry));

const folders: Record<string, Entry[]> = {
  "/Comics": [
    ...subfolders,
    atlas,
    tide,
    { ...item("/Comics/破損した標本.zip"), cover: null, kind: "archive", pageCount: 0, error: "unreadable" },
    ...generated,
  ],
  ...Object.fromEntries(subfolders.slice(1).map(folder => [folder.path, generated.slice(0, 5)])),
  "/Comics/保管庫": [],
  "/Scrapbook 切り抜き帳": [],
  "/Doujin": [train],
  "/Gallery": [{ ...item("/Gallery/Series #1"), kind: "folder" }],
  "/Gallery/Series #1": [loose, views],
};

type Asset = { width: number; height: number; label: string; hue: number };
const json = new Map<string, unknown>([["/api/roots", { roots }]]);
const assets = new Map<string, Asset>();

[...roots, ...Object.values(folders).flat()].forEach((root, index) => {
  if (root.cover && root.path !== "/Comics/保管庫") {
    const [width, height] = index % 7 === 3 ? [320, 240] : index % 5 === 1 ? [170, 260] : [180, 240];
    assets.set(root.cover, { width, height, label: "HS", hue: (root.name.codePointAt(0) ?? 210) + index * 17 });
  }
});

for (const [path, entries] of Object.entries(folders)) {
  let prefix = "";
  const breadcrumbs = path.slice(1).split("/").map(name => ({ name, path: prefix += `/${name}` }));
  json.set(`/api/entries${encodeLibraryPath(path)}`, { path, breadcrumbs, entries } satisfies Shelf);
}

const readable = generated.filter((entry): entry is Extract<Entry, { kind: "archive"; error?: undefined }> =>
  entry.kind === "archive" && entry.error === undefined);
for (const info of [atlas, tide, train, views, loose, ...readable]) {
  const path = encodeLibraryPath(info.path);
  const query = info.kind === "folder-images" ? "?images=direct" : "";
  const pages = Array.from({ length: info.pageCount }, (_, index): Book["pages"][number] => {
    const width = index % 9 === 4 ? 360 : 180;
    const height = 240;
    const image = `/api/pages${path}/${index}${query}`;
    const thumb = `/api/thumbs${path}/${index}${query}`;
    const asset = { width, height, label: String(index + 1).padStart(3, "0"), hue: 190 + index * 13 };
    assets.set(image, asset);
    if (index !== 2) assets.set(thumb, asset);
    if (info === tide && index === 6) return { kind: "unreadable", index, name: `p${index + 1}.png`, thumb };
    if (info === train && index === 3) {
      return { kind: "video", index, name: `p${index + 1}.mp4`, width, height, image, thumb, video: `/api/videos${path}/${index}` };
    }
    return { kind: "image", index, name: `p${index + 1}.png`, width, height, image, thumb };
  });
  json.set(`/api/books${path}${query}`, { path: info.path, title: info.name, pages } satisfies Book);
}

function artwork({ width, height, label, hue }: Asset): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
    <rect width="100%" height="100%" fill="hsl(${hue}, 45%, 27%)"/>
    <ellipse cx="50%" cy="50%" rx="42%" ry="32%" fill="none" stroke="#fff7" stroke-width="2"/>
    <ellipse cx="50%" cy="50%" rx="28%" ry="43%" fill="none" stroke="#fff5" stroke-width="2"/>
    <text x="50%" y="52%" fill="white" font-family="monospace" font-size="38" text-anchor="middle" dominant-baseline="middle">${label}</text>
  </svg>`;
}

export function fakeLibrary(): Plugin {
  const overrides = new Map<string, ReadingOverrides>();
  // ページ一覧で「直前のページ」の印を見られるように、1 冊だけ読みかけにしておく。
  const positions = new Map<string, NonNullable<ReadingState["position"]>>([
    [encodeLibraryPath(atlas.path), { page: 23, updatedAt: "2026-11-28T21:40:00Z" }],
  ]);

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
