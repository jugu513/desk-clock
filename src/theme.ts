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
  { key: "paper", name: "月白", bg: "#f2f5f8", rgb: "242, 245, 248", ink: "#1b232c", muted: "#64717e", accent: "#2f5fd0", accentInk: "#ffffff", line: "rgba(27, 35, 44, 0.12)" },
  { key: "cream", name: "霜白", bg: "#ffffff", rgb: "255, 255, 255", ink: "#18202a", muted: "#62707d", accent: "#2f5fd0", accentInk: "#ffffff", line: "rgba(24, 32, 42, 0.12)" },
  { key: "amber", name: "雾青", bg: "#e1f0ef", rgb: "225, 240, 239", ink: "#16302e", muted: "#54706d", accent: "#1f7f76", accentInk: "#ffffff", line: "rgba(22, 48, 46, 0.12)" },
  { key: "rose", name: "樱粉", bg: "#fbe1ea", rgb: "251, 225, 234", ink: "#3f2430", muted: "#8a6070", accent: "#c25684", accentInk: "#ffffff", line: "rgba(63, 36, 48, 0.12)" },
  { key: "mist", name: "雾蓝", bg: "#dce8f7", rgb: "220, 232, 247", ink: "#1b2d42", muted: "#5b7391", accent: "#3374c4", accentInk: "#ffffff", line: "rgba(27, 45, 66, 0.12)" },
  { key: "mint", name: "薄荷", bg: "#dcf2e4", rgb: "220, 242, 228", ink: "#1c3527", muted: "#5a7d68", accent: "#2f8f5f", accentInk: "#ffffff", line: "rgba(28, 53, 39, 0.12)" },
  { key: "dark", name: "石墨", bg: "#14191f", rgb: "20, 25, 31", ink: "#edf1f6", muted: "#9aa7b6", accent: "#7aa2ff", accentInk: "#0a1730", line: "rgba(237, 241, 246, 0.16)", dark: true },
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
