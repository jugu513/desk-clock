import { currentMonitor as tauriCurrentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./env";
import type { WindowState } from "./types";

export async function windowReady(label: string): Promise<void> {
  if (isTauri) await invoke("window_ready", { label });
}

export async function onMoved(cb: () => void): Promise<void> {
  if (!isTauri) return;
  await getCurrentWindow().onMoved(() => cb());
}

export async function onResized(cb: () => void): Promise<void> {
  if (!isTauri) return;
  await getCurrentWindow().onResized(() => cb());
}

export interface WinRect {
  x: number;
  y: number;
  w: number;
  h: number;
  monitor: string;
  scale: number;
}

export async function currentRect(): Promise<WinRect | null> {
  if (!isTauri) return null;
  try {
    const win = getCurrentWindow();
    const pos = await win.outerPosition();
    const size = await win.innerSize();
    const mon = await tauriCurrentMonitor();
    return {
      x: pos.x,
      y: pos.y,
      w: size.width,
      h: size.height,
      monitor: mon?.name || "",
      scale: mon?.scaleFactor || 1,
    };
  } catch {
    return null;
  }
}

export function toWindowState(r: WinRect): WindowState {
  return {
    x: Math.round(r.x),
    y: Math.round(r.y),
    w: Math.round(r.w),
    h: Math.round(r.h),
    monitor: r.monitor,
    scale: r.scale,
  };
}
