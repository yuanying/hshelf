import type { Plugin } from "vite";
import { encodeLibraryPath, type Book, type Entry, type Root, type Shelf } from "../src/api.ts";

function item(path: string): Root {
  return { path, name: path.slice(path.lastIndexOf("/") + 1), cover: `/api/cover${encodeLibraryPath(path)}` };
}

const roots = ["/Comics", "/Doujin", "/Gallery"].map(item);
const atlas = { ...item("/Comics/北窓の観測記.cbz"), kind: "archive", pageCount: 72 } satisfies Entry;
const tide = { ...item("/Comics/潮と地図.zip"), kind: "archive", pageCount: 9 } satisfies Entry;
const train = { ...item("/Doujin/Night Train"), kind: "book-folder", pageCount: 7 } satisfies Entry;
const views = { ...item("/Gallery/Series #1/風景"), kind: "book-folder", pageCount: 6 } satisfies Entry;
const loose = { ...item("/Gallery/Series #1"), name: "このフォルダの画像", kind: "folder-images", pageCount: 12 } satisfies Entry;

const folders: Record<string, Entry[]> = {
  "/Comics": [
    { ...item("/Comics/保管庫"), kind: "folder" },
    atlas,
    tide,
    { ...item("/Comics/破損した標本.zip"), cover: null, kind: "archive", pageCount: 0, error: "unreadable" },
  ],
  "/Comics/保管庫": [],
  "/Doujin": [train],
  "/Gallery": [{ ...item("/Gallery/Series #1"), kind: "folder" }],
  "/Gallery/Series #1": [loose, views],
};

type Asset = { width: number; height: number; label: string; hue: number };
const json = new Map<string, unknown>([["/api/roots", { roots }]]);
const assets = new Map<string, Asset>();

for (const root of [...roots, ...Object.values(folders).flat()]) {
  if (root.cover && root.path !== "/Comics/保管庫") {
    assets.set(root.cover, { width: 180, height: 240, label: "HS", hue: root.name.codePointAt(0) ?? 210 });
  }
}

for (const [path, entries] of Object.entries(folders)) {
  let prefix = "";
  const breadcrumbs = path.slice(1).split("/").map(name => ({ name, path: prefix += `/${name}` }));
  json.set(`/api/entries${encodeLibraryPath(path)}`, { path, breadcrumbs, entries } satisfies Shelf);
}

for (const info of [atlas, tide, train, views, loose]) {
  const path = encodeLibraryPath(info.path);
  const query = info.kind === "folder-images" ? "?images=direct" : "";
  const pages = Array.from({ length: info.pageCount }, (_, index) => {
    const width = index % 9 === 4 ? 360 : 180;
    const height = 240;
    const image = `/api/pages${path}/${index}${query}`;
    const thumb = `/api/thumbs${path}/${index}${query}`;
    const asset = { width, height, label: String(index + 1).padStart(3, "0"), hue: 190 + index * 13 };
    assets.set(image, asset);
    if (index !== 2) assets.set(thumb, asset);
    return { index, name: `p${index + 1}.png`, width, height, image, thumb };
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
  return {
    name: "hshelf-fake-library",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        if (request.method !== "GET" || !url.pathname.startsWith("/api/")) return next();
        const key = url.pathname + url.search;
        const asset = assets.get(key);
        if (asset) {
          response.setHeader("Content-Type", "image/svg+xml");
          response.end(artwork(asset));
          return;
        }
        response.setHeader("Content-Type", "application/json");
        response.statusCode = json.has(key) ? 200 : 404;
        response.end(JSON.stringify(json.get(key) ?? { error: "not_found" }));
      });
    },
  };
}
