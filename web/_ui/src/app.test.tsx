// @vitest-environment happy-dom

import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "./app";

const container = document.createElement("div");
document.body.append(container);

async function open(href: string, responses: Record<string, unknown>) {
  history.replaceState(null, "", href);
  vi.stubGlobal("fetch", (url: string) => Promise.resolve(
    Object.hasOwn(responses, url)
      ? Response.json(responses[url])
      : Response.json({ error: "not_found" }, { status: 404 }),
  ));
  await act(() => render(<App />, container));
}

afterEach(() => {
  act(() => render(null, container));
  vi.unstubAllGlobals();
});

test("uses the server's breadcrumbs when opening an encoded shelf directly", async () => {
  await open("/shelf/%E8%B3%87%E6%96%99/Series%20%231", {
    "/api/roots": { roots: [{ name: "資料", path: "/資料", cover: null }] },
    "/api/entries/%E8%B3%87%E6%96%99/Series%20%231": {
      path: "/資料/Series #1",
      breadcrumbs: [
        { name: "資料", path: "/資料" },
        { name: "Series #1", path: "/資料/Series #1" },
      ],
      entries: [],
    },
  });

  await vi.waitFor(() => {
    const breadcrumbs = container.querySelector('nav[aria-label="パンくず"]');
    expect(breadcrumbs?.querySelector('[aria-current="page"]')?.textContent).toBe("Series #1");
    expect(breadcrumbs?.querySelector('a[href="/shelf/%E8%B3%87%E6%96%99"]')?.textContent).toBe("資料");
  });
});

test("keeps the API's shelf order and identifies each type of entry", async () => {
  await open("/shelf/Comics", {
    "/api/roots": { roots: [] },
    "/api/entries/Comics": {
      path: "/Comics",
      breadcrumbs: [{ name: "Comics", path: "/Comics" }],
      entries: [
        { kind: "folder", name: "Series 2", path: "/Comics/Series 2", cover: null },
        { kind: "folder", name: "Series 10", path: "/Comics/Series 10", cover: null },
        { kind: "archive", name: "Atlas.zip", path: "/Comics/Atlas.zip", pageCount: 3, cover: null },
        { kind: "book-folder", name: "Night Train", path: "/Comics/Night Train", pageCount: 7, cover: null },
        { kind: "folder-images", name: "このフォルダの画像", path: "/Comics", pageCount: 2, cover: null },
      ],
    },
  });

  await vi.waitFor(() => {
    const list = container.querySelector('ul[aria-label="フォルダの中身"]');
    expect([...(list?.querySelectorAll("strong") ?? [])].map(item => item.textContent)).toEqual([
      "Series 2", "Series 10", "Atlas.zip", "Night Train", "このフォルダの画像",
    ]);
    expect(list?.querySelector('a[href="/shelf/Comics/Series%202"]')?.textContent).toContain("フォルダ");
    expect(list?.querySelector('a[href="/book/Comics/Atlas.zip"]')?.textContent).toMatch(/ZIP.*3 ページ/);
    expect(list?.querySelector('a[href="/book/Comics/Night%20Train"]')?.textContent).toMatch(/漫画フォルダ.*7 ページ/);
    expect(list?.querySelector('a[href="/book/Comics?images=direct"]')?.textContent).toContain("2 ページ");
  });
});

test("replaces a failed cover with a placeholder but keeps the root link", async () => {
  await open("/", {
    "/api/roots": { roots: [{ name: "Gallery", path: "/Gallery", cover: "/api/cover/Gallery" }] },
  });

  const root = await vi.waitFor(() => {
    const link = container.querySelector('a[href="/shelf/Gallery"]:has(img)');
    if (!link) throw new Error("Gallery cover link did not appear");
    return link;
  });
  act(() => { root.querySelector("img")?.dispatchEvent(new Event("error")); });

  expect(root.textContent).toContain("画像なし");
  expect(root.querySelector("img")).toBeNull();
});

test("marks the last-read page when returning to the direct images list", async () => {
  await open("/book/Comics?images=direct&from=0", {
    "/api/books/Comics?images=direct": {
      path: "/Comics",
      title: "このフォルダの画像",
      pages: [0, 1].map(index => ({
        kind: "image", index, name: `p${index + 1}.png`, width: 600, height: 900,
        image: `/api/pages/Comics/${index}?images=direct`,
        thumb: `/api/thumbs/Comics/${index}?images=direct`,
      })),
    },
  });

  await vi.waitFor(() => {
    const current = [...container.querySelectorAll('a[aria-current="true"]')];
    expect(current.map(link => link.getAttribute("href"))).toEqual(["/read/Comics?images=direct&page=0"]);
    expect(current[0].textContent).toContain("直前のページ");
  });
});

// 数百冊のフォルダから名前で本を見つけられること（絞り込みが効かなくなる不具合を防ぐ）。
test("narrows a shelf to the entries whose names match the filter", async () => {
  await open("/shelf/Comics", {
    "/api/roots": { roots: [] },
    "/api/entries/Comics": {
      path: "/Comics",
      breadcrumbs: [{ name: "Comics", path: "/Comics" }],
      entries: [
        { kind: "archive", name: "Atlas 01.zip", path: "/Comics/Atlas 01.zip", pageCount: 3, cover: null },
        { kind: "archive", name: "Night Train.cbz", path: "/Comics/Night Train.cbz", pageCount: 7, cover: null },
        { kind: "archive", name: "Ａｔｌａｓ 02.zip", path: "/Comics/Ａｔｌａｓ 02.zip", pageCount: 5, cover: null },
      ],
    },
  });
  const filter = await vi.waitFor(() => {
    const input = container.querySelector<HTMLInputElement>('input[type="search"]');
    if (!input) throw new Error("filter did not appear");
    return input;
  });

  act(() => {
    filter.value = "atlas";
    filter.dispatchEvent(new Event("input", { bubbles: true }));
  });

  expect([...container.querySelectorAll('ul[aria-label="フォルダの中身"] strong')].map(item => item.textContent))
    .toEqual(["Atlas 01.zip", "Ａｔｌａｓ 02.zip"]);
});

// このブラウザで読みかけた本へ、トップから 1 回で戻れること（栞の記録が一覧に出なくなる不具合を防ぐ）。
test("offers the books read in this browser on the top screen", async () => {
  localStorage.setItem("hshelf.bookmarks.v1", JSON.stringify([
    { path: "/Comics/Atlas.zip", direct: false, title: "Atlas.zip", shelf: "Comics", cover: null, page: 4, total: 30, at: 1 },
  ]));
  try {
    await open("/", { "/api/roots": { roots: [] } });

    const resume = container.querySelector('a[href="/read/Comics/Atlas.zip"]');
    expect(resume?.textContent).toContain("Atlas.zip");
    expect(resume?.textContent).toContain("5 / 30");
  } finally {
    localStorage.clear();
  }
});
