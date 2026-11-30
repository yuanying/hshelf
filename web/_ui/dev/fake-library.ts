import type { Plugin } from "vite";
import { encodeLibraryPath, type Book, type Entry, type ReadingOverrides, type ReadingState, type Root, type Shelf } from "../src/api.ts";

function item(path: string): Root {
  return { path, name: path.slice(path.lastIndexOf("/") + 1), cover: `/api/cover${encodeLibraryPath(path)}` };
}

const roots = ["/Comics", "/Doujin", "/Gallery"].map(item);
const atlas = { ...item("/Comics/北窓の観測記.cbz"), kind: "archive", pageCount: 72 } satisfies Entry;
const tide = { ...item("/Comics/潮と地図.zip"), kind: "archive", pageCount: 9 } satisfies Entry;
const train = { ...item("/Doujin/Night Train"), kind: "book-folder", pageCount: 7 } satisfies Entry;
const views = { ...item("/Gallery/Series #1/風景"), kind: "book-folder", pageCount: 6 } satisfies Entry;
const loose = { ...item("/Gallery/Series #1"), name: "このフォルダの画像", kind: "folder-images", pageCount: 12 } satisfies Entry;

const titles = ["小さな灯台", "月面郵便局", "霞の港", "山の音を集める旅", "曇天航路", "雨あがりの温室", "真昼の星図", "砂上の駅", "遠い街からの手紙", "夜の潮目"];
const editions = Array.from({ length: 200 }, (_, index) => {
  const extension = index % 4 === 0 ? "zip" : "cbz";
  const title = index === 1 ? "波止場から見えた十二の灯についての長い覚え書き" : titles[index % titles.length];
  return {
    ...item(`/Comics/${title} ${String(1 + Math.floor(index / titles.length)).padStart(2, "0")}.${extension}`),
    kind: "archive", pageCount: 12 + index % 7,
  } satisfies Entry;
});
const harbor = { ...item("/Comics/青い港の日誌"), kind: "book-folder", pageCount: 12 } satisfies Entry;
const folders: Record<string, Entry[]> = {
  "/Comics": [
    { ...item("/Comics/保管庫"), kind: "folder", cover: null }, atlas, tide, harbor,
    { ...item("/Comics/破損した標本.zip"), cover: null, kind: "archive", pageCount: 0, error: "unreadable" },
    ...editions,
  ],
  "/Comics/保管庫": [],
  "/Doujin": [train],
  "/Gallery": [{ ...item("/Gallery/Series #1"), kind: "folder" }],
  "/Gallery/Series #1": [loose, views],
};

type Asset = { width: number; height: number; label: string; seed: number; interior?: boolean };
const json = new Map<string, unknown>([["/api/roots", { roots }]]);
const assets = new Map<string, Asset>();

for (const [index, entry] of [...roots, ...Object.values(folders).flat()].entries()) {
  if (entry.cover) {
    assets.set(entry.cover, {
      width: index % 5 === 2 ? 320 : 180, height: 240,
      label: String(index + 1).padStart(2, "0"), seed: index,
    });
  }
}

for (const [path, entries] of Object.entries(folders)) {
  let prefix = "";
  const breadcrumbs = path.slice(1).split("/").map(name => ({ name, path: prefix += `/${name}` }));
  json.set(`/api/entries${encodeLibraryPath(path)}`, { path, breadcrumbs, entries } satisfies Shelf);
}

for (const [seed, info] of [atlas, tide, train, views, loose, harbor, ...editions].entries()) {
  const path = encodeLibraryPath(info.path);
  const query = info.kind === "folder-images" ? "?images=direct" : "";
  const pages = Array.from({ length: info.pageCount }, (_, index) => {
    const width = index % 9 === 4 ? 360 : 180;
    const height = 240;
    const image = `/api/pages${path}/${index}${query}`;
    const thumb = `/api/thumbs${path}/${index}${query}`;
    const name = `p${index + 1}.png`;
    if (info === atlas && index === 2) return { kind: "unreadable" as const, index, name, thumb };
    const asset = { width, height, label: String(index + 1).padStart(3, "0"), seed: seed * 11 + index, interior: index !== 0 };
    assets.set(image, asset);
    assets.set(thumb, asset);
    return { kind: "image" as const, index, name, width, height, image, thumb };
  });
  json.set(`/api/books${path}${query}`, { path: info.path, title: info.name, pages } satisfies Book);
}

const palettes = [
  ["#d8c9a6", "#293c3c", "#ac593e"], ["#b8c1a3", "#354332", "#e3a654"], ["#dbc0a9", "#443c48", "#b66a59"],
  ["#e0d0a9", "#40392b", "#73928b"], ["#bacbca", "#28354d", "#b76751"], ["#d9bc96", "#493a2d", "#b55c38"],
];

function artwork({ width, height, label, seed, interior }: Asset): string {
  const [paper, ink, wash] = palettes[seed % palettes.length];
  const rise = 52 + seed % 31;
  const landscape = `<circle cx="${width * (seed % 2 ? .69 : .3)}" cy="${rise}" r="25" fill="${wash}"/>
    <path d="M0 150 ${width * .32} ${90 + seed % 25} ${width * .61} 144 ${width * .82} ${111 - seed % 15} ${width} 134 V178 H0Z" fill="${ink}"/>
    <path d="M0 150 Q${width * .4} 140 ${width * .62} 161 T${width} 159 V185 H0Z" fill="${wash}" opacity=".86"/>
    <path d="M14 158h${width * .41} m12 6h${width * .28} m28 6h${width * .24}" stroke="${paper}" opacity=".72" stroke-width=".7"/>
    <path d="M${width * .64} 143v-20h4v20m-5 -20 3 -4 3 4" fill="${paper}" stroke="${paper}" stroke-width=".5"/>`;
  const folio = interior ? `
    <rect width="100%" height="100%" fill="#f3ead7"/>
    <text x="12" y="18" fill="${ink}" font-family="serif" font-size="7" letter-spacing="1.2">NORTH WINDOW / FIELD NOTES</text>
    <path d="M12 24H${width - 12}M12 215H${width - 12}" stroke="${ink}" stroke-width=".5"/>
    <svg x="12" y="32" width="${width - 24}" height="128" viewBox="0 35 ${width} 143" preserveAspectRatio="xMidYMid slice">
      <rect width="100%" height="100%" y="35" fill="${paper}"/>${landscape}
    </svg>
    <g stroke="${ink}" opacity=".65" stroke-width="1">${[0, 1, 2, 3, 4].map(row => `<path d="M12 ${172 + row * 7}h${(width - 24) * (1 - ((row + seed) % 5) * .11)}"/>`).join("")}</g>
    <text x="${width / 2}" y="228" fill="${ink}" font-family="serif" font-size="8" text-anchor="middle">${label}</text>` : `
    <rect width="100%" height="100%" fill="${paper}"/>
    ${landscape}
    <rect y="181" width="100%" height="59" fill="${ink}"/>
    <rect x="8" y="8" width="${width - 16}" height="224" fill="none" stroke="${wash}" stroke-width=".65"/>
    <text x="16" y="26" fill="${ink}" font-family="monospace" font-size="7" letter-spacing="1.2">SMALL EDITIONS</text>
    <text x="16" y="204" fill="${paper}" font-family="serif" font-size="15" letter-spacing="1">${["Observatory", "The Orchard", "Faraway Sea", "Tidal Notes", "Quiet Harbor", "Amber Route"][seed % 6]}</text>
    <text x="16" y="219" fill="${paper}" font-family="monospace" font-size="7" letter-spacing="1">FIELD BOOK / ${label}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${folio}</svg>`;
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
