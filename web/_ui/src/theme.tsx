import { useEffect, useState } from "preact/hooks";

// 配色の選択。system は OS の設定 (prefers-color-scheme) に従う。手動の選択だけを localStorage に持つ。
export type ThemeChoice = "system" | "light" | "dark";
export type Theme = "light" | "dark";

const key = "hshelf.theme";
// <meta name="theme-color"> に出す地の色。一覧は style.css の --bg、リーダーは暗い地 (--stage と潮灯りの地) に揃える。
const barColors: Record<Theme, string> = { dark: "#0e1316", light: "#f4f5f1" };
const readerBarColors: Record<Theme, string> = { dark: "#0e1316", light: "#14181d" };
const listeners = new Set<() => void>();

function systemPrefersLight() {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches;
}

function storedChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(key);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

let chosen = storedChoice();

export function themeChoice(): ThemeChoice {
  return chosen;
}

export function resolveTheme(choice: ThemeChoice): Theme {
  if (choice !== "system") return choice;
  return systemPrefersLight() ? "light" : "dark";
}

export function applyTheme() {
  document.documentElement.dataset.theme = resolveTheme(chosen);
  listeners.forEach(listener => listener());
}

export function setThemeChoice(choice: ThemeChoice) {
  chosen = choice;
  try {
    if (choice === "system") localStorage.removeItem(key);
    else localStorage.setItem(key, choice);
  } catch {
    // 保存できなくても、このページの間は選んだ配色にする。
  }
  applyTheme();
}

// OS の設定が変わったら、system を選んでいるときだけ追従する。
export function watchSystemTheme() {
  applyTheme();
  if (typeof matchMedia !== "function") return;
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", applyTheme);
}

export function setBarColor(theme: Theme, reader: boolean) {
  const color = (reader ? readerBarColors : barColors)[theme];
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
}

export function useTheme(): { choice: ThemeChoice; theme: Theme } {
  const read = () => ({ choice: chosen, theme: resolveTheme(chosen) });
  const [state, setState] = useState(read);
  useEffect(() => {
    const listener = () => setState(read());
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return state;
}

const order: ThemeChoice[] = ["system", "light", "dark"];
const labels: Record<ThemeChoice, string> = { system: "自動", light: "明るい", dark: "暗い" };
const marks: Record<ThemeChoice, string> = { system: "◐", light: "☀", dark: "☾" };

// 上端のバーの右端に置く切り替え。押すたびに 自動 → 明るい → 暗い と巡る。
export function ThemeToggle() {
  const { choice } = useTheme();
  const next = order[(order.indexOf(choice) + 1) % order.length];
  const detail = choice === "system" ? "自動（OS の設定に合わせる）" : labels[choice];
  return (
    <button type="button" className="theme-toggle" onClick={() => setThemeChoice(next)}
      aria-label={`配色: ${detail}。押すと${labels[next]}にする`} title={`配色: ${detail}`}>
      <span aria-hidden="true" className="theme-mark">{marks[choice]}</span>
      <span className="theme-label" aria-hidden="true">{labels[choice]}</span>
    </button>
  );
}
