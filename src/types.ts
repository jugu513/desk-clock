export interface WindowState {
  x: number;
  y: number;
  w: number;
  h: number;
  monitor: string;
  scale: number;
}

export interface WorldClock {
  label: string;
  tz: string;
}

export interface Countdown {
  enabled: boolean;
  label: string;
  date: string;
}

export interface AiSettings {
  enabled: boolean;
  mode: "fast" | "standard" | "precise";
  base_url: string;
  model: string;
  api_key: string;
}

export interface AiPlan {
  mode: string;
  plan: string;
  review: string;
  authorized: boolean;
  rounds: number;
  choice: string;
}

export interface AiApplyResult {
  messages: string[];
  history_id: string;
}

export interface AiHistoryEntry {
  id: string;
  at: string;
  instruction: string;
  mode: string;
  plan: string;
  review: string;
  authorized: boolean;
  rounds: number;
  choice: string;
  messages: string[];
  undoable: boolean;
  undone: boolean;
  undo_note: string;
  undo_data: string;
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
  pomo_task: string;
  sound: boolean;
  sound_file: string;
  volume: number;
  quiet_start: string;
  quiet_end: string;
  notify: boolean;
  world_clocks: WorldClock[];
  countdown: Countdown;
  data_dir: string;
  backup_keep: number;
  last_backup: string | null;
  widget_window: WindowState | null;
  mode: "clock" | "timer" | "pomodoro";
  ai: AiSettings;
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

export interface DayStats {
  rounds: number;
  minutes: number;
}

export interface Stats {
  days: Record<string, DayStats>;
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
  stats: Stats;
  paths: PathsInfo;
  version: string;
}

export interface ImportResult {
  imported: number;
  skipped: number;
}
