// @vitest-environment happy-dom

import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, test, vi } from "vitest";
import { applyTheme, setThemeChoice, ThemeToggle } from "./theme";

const container = document.createElement("div");
document.body.append(container);

function prefersLight(matches: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches, media: query, addEventListener() {}, removeEventListener() {} }));
}

afterEach(() => {
  act(() => render(null, container));
  setThemeChoice("system");
  vi.unstubAllGlobals();
});

// 何も選んでいなければ OS の設定 (prefers-color-scheme) に従う。
test("follows the OS colour scheme until a theme is chosen", () => {
  prefersLight(true);
  applyTheme();
  expect(document.documentElement.dataset.theme).toBe("light");
});

// 手で選んだ配色は OS の設定より優先され、このブラウザに残る。
test("keeps a chosen theme over the OS setting and remembers it", () => {
  prefersLight(true);
  act(() => render(<ThemeToggle />, container));
  const toggle = container.querySelector("button");

  act(() => { toggle?.click(); }); // 自動 → 明るい
  act(() => { toggle?.click(); }); // 明るい → 暗い

  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(localStorage.getItem("hshelf.theme")).toBe("dark");
  expect(toggle?.getAttribute("aria-label")).toContain("配色: 暗い");
});
