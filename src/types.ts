export interface WindowState {
  x: number;
  y: number;
  w: number;
  h: number;
  monitor: string;
  scale: number;
}

export interface Settings {
  version: number;
  theme: "light" | "dark" | "system";
  widget_style: "card" | "plain" | "minimal";
  widget_color: string;
  opacity: number;
  font_size: number;
  time_format: "24" | "12";
  show_seconds: boolean;
  show_date: boolean;
  show_weekday: boolean;
  show_lunar: boolean;
  autostart: boolean;
  hotkey_toggle: string;
  hotkey_pomodoro: string;
  timer_h: number;
  timer_m: number;
  timer_s: number;
  pomodoro_work_min: number;
  pomodoro_break_min: number;
  pomodoro_rounds: number;
  sound: boolean;
  notify: boolean;
  data_dir: string;
  backup_keep: number;
  last_backup: string | null;
  widget_window: WindowState | null;
  mode: "clock" | "timer" | "pomodoro";
}

export interface TimerSnapshot {
  mode: "clock" | "timer" | "pomodoro";
  timer_total_ms: number;
  timer_remaining_ms: number;
  timer_running: boolean;
  timer_started: boolean;
  pomo_work_ms: number;
  pomo_break_ms: number;
  pomo_rounds: number;
  pomo_round: number;
  pomo_phase: "work" | "break";
  pomo_remaining_ms: number;
  pomo_running: boolean;
  pomo_started: boolean;
  pomo_done: boolean;
}

export interface PathsInfo {
  root_dir: string;
  data_dir: string;
  backups_dir: string;
  logs_dir: string;
  program_dir: string;
  webview_dir: string;
}

export interface DataUsage {
  paths: PathsInfo;
  data_bytes: number;
  settings_bytes: number;
  backups_bytes: number;
  backup_count: number;
  webview_bytes: number;
  program_bytes: number;
}

export interface Bootstrap {
  settings: Settings;
  timer: TimerSnapshot;
  paths: PathsInfo;
  version: string;
}

export interface ImportResult {
  imported: number;
  skipped: number;
}
