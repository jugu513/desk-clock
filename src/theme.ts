export interface WidgetColorDef {
  key: string;
  name: string;
  bg: string;
  rgb: string;
  ink: string;
  muted: string;
  accent: string;
  accentInk: string;
  line: string;
  dark?: boolean;
}

export const WIDGET_COLORS: WidgetColorDef[] = [
  { key: "paper", name: "暖纸", bg: "#f6efe1", rgb: "246, 239, 225", ink: "#3a3128", muted: "#857762", accent: "#b98b4a", accentInk: "#fffaf2", line: "rgba(58, 49, 40, 0.12)" },
  { key: "cream", name: "米白", bg: "#fffaf0", rgb: "255, 250, 240", ink: "#3b352c", muted: "#8c8272", accent: "#c79a4e", accentInk: "#fffaf2", line: "rgba(59, 53, 44, 0.12)" },
  { key: "amber", name: "暖黄", bg: "#ffe9b8", rgb: "255, 233, 184", ink: "#42351c", muted: "#94794a", accent: "#c58a1e", accentInk: "#fffaf2", line: "rgba(66, 53, 28, 0.12)" },
  { key: "rose", name: "浅粉", bg: "#ffe1e3", rgb: "255, 225, 227", ink: "#432a2d", muted: "#9a6f73", accent: "#d47b84", accentInk: "#fffaf2", line: "rgba(67, 42, 45, 0.12)" },
  { key: "mist", name: "雾蓝", bg: "#dce9f5", rgb: "220, 233, 245", ink: "#243447", muted: "#64798f", accent: "#5a8fc0", accentInk: "#fffaf2", line: "rgba(36, 52, 71, 0.12)" },
  { key: "mint", name: "薄荷", bg: "#ddf1e0", rgb: "221, 241, 224", ink: "#23392a", muted: "#63836c", accent: "#5a9a6e", accentInk: "#fffaf2", line: "rgba(35, 57, 42, 0.12)" },
  { key: "dark", name: "深色", bg: "#1f1d1b", rgb: "31, 29, 27", ink: "#f2ead9", muted: "#a89f8e", accent: "#d9b36c", accentInk: "#2a2003", line: "rgba(242, 234, 217, 0.16)", dark: true },
];

export function colorDef(key: string): WidgetColorDef {
  return WIDGET_COLORS.find((c) => c.key === key) || WIDGET_COLORS[0];
}

export function resolvedTheme(theme: string): "light" | "dark" {
  if (theme === "light" || theme === "dark") return theme;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyAppTheme(theme: string): void {
  document.documentElement.dataset.theme = resolvedTheme(theme);
}

export function applyWidgetTheme(
  root: HTMLElement,
  colorKey: string,
  opacity: number,
  style: string,
): void {
  const def = colorDef(colorKey);
  root.dataset.style = style;
  root.style.setProperty("--w-bg", def.bg);
  root.style.setProperty("--w-rgb", def.rgb);
  root.style.setProperty("--w-ink", def.ink);
  root.style.setProperty("--w-muted", def.muted);
  root.style.setProperty("--w-accent", def.accent);
  root.style.setProperty("--w-accent-ink", def.accentInk);
  root.style.setProperty("--w-line", def.line);
  root.style.setProperty("--w-alpha", String(Math.min(1, Math.max(0.35, opacity))));
}
