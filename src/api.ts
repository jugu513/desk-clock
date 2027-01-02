import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { isTauri } from "./env";
import { mockInvoke, mockListen } from "./mock";
import type * as T from "./types";

export async function call<Res>(cmd: string, args?: Record<string, unknown>): Promise<Res> {
  if (isTauri) return invoke<Res>(cmd, args as Record<string, unknown>);
  return mockInvoke(cmd, args || {}) as Promise<Res>;
}

export function onEvent(name: string, cb: (payload: any) => void): Promise<UnlistenFn | (() => void)> {
  if (isTauri) return listen(name, (e) => cb(e.payload));
  return Promise.resolve(mockListen(name, cb));
}

export const api = {
  bootstrap: () => call<T.Bootstrap>("bootstrap"),
  getSettings: () => call<T.Settings>("get_settings"),
  saveSettings: (settings: T.Settings) => call<T.Settings>("save_settings", { settings }),
  getHotkeyErrors: () => call<string[]>("get_hotkey_errors"),

  getTimerState: () => call<T.TimerSnapshot>("get_timer_state"),
  setMode: (mode: string) => call<T.TimerSnapshot>("set_mode", { mode }),
  timerSet: (h: number, m: number, s: number) => call<T.TimerSnapshot>("timer_set", { h, m, s }),
  timerStart: () => call<T.TimerSnapshot>("timer_start"),
  timerPause: () => call<T.TimerSnapshot>("timer_pause"),
  timerToggle: () => call<T.TimerSnapshot>("timer_toggle"),
  timerReset: () => call<T.TimerSnapshot>("timer_reset"),
  pomodoroStart: () => call<T.TimerSnapshot>("pomodoro_start"),
  pomodoroPause: () => call<T.TimerSnapshot>("pomodoro_pause"),
  pomodoroToggle: () => call<T.TimerSnapshot>("pomodoro_toggle"),
  pomodoroReset: () => call<T.TimerSnapshot>("pomodoro_reset"),
  pomodoroSkip: () => call<T.TimerSnapshot>("pomodoro_skip"),
  setPomoTask: (task: string) => call<T.Settings>("set_pomo_task", { task }),

  getStats: () => call<T.Stats>("get_stats"),
  clearStats: () => call<T.Stats>("clear_stats"),
  recordManual: (date: string, minutes: number) => call<T.Stats>("record_manual", { date, minutes }),
  readSoundFile: (path: string) => call<string>("read_sound_file", { path }),

  setWidgetWindowState: (winState: T.WindowState) => call<void>("set_widget_window_state", { winState }),
  toggleWidget: () => call<boolean>("toggle_widget"),
  showWidget: () => call<void>("show_widget"),
  hideWidget: () => call<void>("hide_widget"),
  openSettings: () => call<void>("open_settings"),

  setDataDir: (dir: string) => call<T.Settings>("set_data_dir", { dir }),
  dataUsage: () => call<T.DataUsage>("data_usage"),
  backupNow: () => call<string>("backup_now"),
  clearBackups: () => call<void>("clear_backups"),
  clearWebviewCache: () => call<number>("clear_webview_cache"),
  openFolder: (kind: string) => call<void>("open_folder", { kind }),
  exportAll: () => call<string>("export_all"),
  importPath: (path: string) => call<T.ImportResult>("import_path", { path }),
  openUrl: (url: string) => call<void>("open_url", { url }),
  aiPlanClock: (instruction: string) => call<T.AiPlan>("ai_plan_clock", { instruction }),
  aiApplyClock: (instruction: string, plan: T.AiPlan) => call<T.AiApplyResult>("ai_apply_clock", { instruction, plan }),
  aiHistoryList: () => call<T.AiHistoryEntry[]>("ai_history_list"),
  aiHistoryUndo: (id: string) => call<string>("ai_history_undo", { id }),
  quitApp: () => call<void>("quit_app"),
  uninstallApp: (deleteData: boolean) => call<void>("uninstall_app", { deleteData }),
  async pickImportPath(): Promise<string | null> {
    if (!isTauri) return null;
    const picked = await openDialog({
      multiple: false,
      title: "导入设置（.zip 备份）",
      filters: [{ name: "zip 备份", extensions: ["zip"] }],
    });
    return typeof picked === "string" ? picked : null;
  },
  async pickSoundFile(): Promise<string | null> {
    if (!isTauri) return null;
    const picked = await openDialog({
      multiple: false,
      title: "选择提示音文件",
      filters: [{ name: "音频", extensions: ["mp3", "wav", "ogg", "m4a", "aac", "flac"] }],
    });
    return typeof picked === "string" ? picked : null;
  },
};
