import { getCurrentWindow } from "@tauri-apps/api/window";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type ViewName = "widget" | "settings";

export interface RouteInfo {
  view: ViewName;
  label: string;
}

export function getRoute(): RouteInfo {
  if (isTauri) {
    const label = getCurrentWindow().label;
    if (label === "settings") return { view: "settings", label };
    return { view: "widget", label: "widget" };
  }
  const p = new URLSearchParams(location.search);
  const view: ViewName = p.get("view") === "settings" ? "settings" : "widget";
  return { view, label: view };
}
