import { todayKey } from "./extra";
import { isQuietNow } from "./quiet";
import type * as T from "./types";

const KEY = "deskclock-mock-v1";
const NO_POPUP = "deskclock-mock-no-popup";

interface MockStore {
  settings: T.Settings;
  visible: boolean;
  stats: T.Stats;
}

const listeners = new Map<string, Set<(p: any) => void>>();

function emit(name: string, payload: any = null): void {
  listeners.get(name)?.forEach((cb) => {
    try {
      cb(payload);
    } catch (e) {
      console.error(e);
    }
  });
}

export function mockListen(name: string, cb: (p: any) => void): () => void {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name)!.add(cb);
  return () => listeners.get(name)?.delete(cb);
}

function nowIso(): string {
  const d = new Date();
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  return `${local}${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

function defaultSettings(): T.Settings {
  return {
    version: 1,
    theme: "system",
    widget_style: "card",
    widget_color: "paper",
    opacity: 0.95,
    font_size: 48,
    time_format: "24",
    show_seconds: true,
    show_date: true,
    show_weekday: true,
    show_lunar: false,
    autostart: true,
    hotkey_toggle: "Ctrl+Alt+T",
    hotkey_pomodoro: "Ctrl+Alt+P",
    timer_h: 0,
    timer_m: 5,
    timer_s: 0,
    pomodoro_work_min: 25,
    pomodoro_break_min: 5,
    pomodoro_rounds: 4,
    pomo_task: "",
    sound: true,
    sound_file: "",
    volume: 70,
    quiet_start: "22:00",
    quiet_end: "08:00",
    notify: true,
    world_clocks: [],
    countdown: { enabled: false, label: "", date: "" },
    data_dir: "",
    backup_keep: 10,
    last_backup: null,
    widget_window: null,
    mode: "clock",
  };
}

function load(): MockStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockStore>;
      return {
        settings: { ...defaultSettings(), ...(parsed.settings || {}) },
        visible: parsed.visible !== false,
        stats: parsed.stats && parsed.stats.days ? parsed.stats : { days: {} },
      };
    }
  } catch {
    /* ignore */
  }
  const s: MockStore = { settings: defaultSettings(), visible: true, stats: { days: {} } };
  save(s);
  return s;
}

function save(s: MockStore): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

// ---------- 模拟计时引擎（与 Rust 端逻辑一致） ----------
interface MockEngine {
  mode: "clock" | "timer" | "pomodoro";
  timer_total_ms: number;
  timer_remaining_ms: number;
  timer_running: boolean;
  timer_started: boolean;
  timer_end_ms: number | null;
  pomo_work_ms: number;
  pomo_break_ms: number;
  pomo_rounds: number;
  pomo_round: number;
  pomo_phase: "work" | "break";
  pomo_remaining_ms: number;
  pomo_running: boolean;
  pomo_started: boolean;
  pomo_end_ms: number | null;
  pomo_done: boolean;
}

function timerMs(h: number, m: number, s: number): number {
  return (Math.min(99, h) * 3600 + Math.min(59, m) * 60 + Math.min(59, s)) * 1000;
}

function ceilSec(ms: number): number {
  return ms <= 0 ? 0 : Math.ceil(ms / 1000) * 1000;
}

function pomoUnit(): number {
  // 仅浏览器预览测试用：设置 deskclock-mock-pomo-seconds=1 时把「分钟」当「秒」跑，方便验证自动切换
  try {
    return localStorage.getItem("deskclock-mock-pomo-seconds") === "1" ? 1000 : 60000;
  } catch {
    return 60000;
  }
}

function createEngine(s: T.Settings): MockEngine {
  const unit = pomoUnit();
  const work = Math.min(180, Math.max(1, s.pomodoro_work_min)) * unit;
  const brk = Math.min(60, Math.max(1, s.pomodoro_break_min)) * unit;
  const total = Math.max(1000, timerMs(s.timer_h, s.timer_m, s.timer_s));
  return {
    mode: s.mode === "timer" || s.mode === "pomodoro" ? s.mode : "clock",
    timer_total_ms: total,
    timer_remaining_ms: total,
    timer_running: false,
    timer_started: false,
    timer_end_ms: null,
    pomo_work_ms: work,
    pomo_break_ms: brk,
    pomo_rounds: Math.min(12, Math.max(1, s.pomodoro_rounds)),
    pomo_round: 1,
    pomo_phase: "work",
    pomo_remaining_ms: work,
    pomo_running: false,
    pomo_started: false,
    pomo_end_ms: null,
    pomo_done: false,
  };
}

let engine: MockEngine | null = null;

function eng(): MockEngine {
  if (!engine) engine = createEngine(load().settings);
  return engine;
}

function currentTimerRemaining(e: MockEngine, now: number): number {
  return e.timer_running && e.timer_end_ms != null ? Math.max(0, e.timer_end_ms - now) : e.timer_remaining_ms;
}

function currentPomoRemaining(e: MockEngine, now: number): number {
  return e.pomo_running && e.pomo_end_ms != null ? Math.max(0, e.pomo_end_ms - now) : e.pomo_remaining_ms;
}

function snapshot(): T.TimerSnapshot {
  const e = eng();
  const now = Date.now();
  return {
    mode: e.mode,
    timer_total_ms: e.timer_total_ms,
    timer_remaining_ms: ceilSec(currentTimerRemaining(e, now)),
    timer_running: e.timer_running,
    timer_started: e.timer_started,
    pomo_work_ms: e.pomo_work_ms,
    pomo_break_ms: e.pomo_break_ms,
    pomo_rounds: e.pomo_rounds,
    pomo_round: e.pomo_round,
    pomo_phase: e.pomo_phase,
    pomo_remaining_ms: ceilSec(currentPomoRemaining(e, now)),
    pomo_running: e.pomo_running,
    pomo_started: e.pomo_started,
    pomo_done: e.pomo_done,
  };
}

function applySettings(s: T.Settings): void {
  const e = eng();
  const unit = pomoUnit();
  const work = Math.min(180, Math.max(1, s.pomodoro_work_min)) * unit;
  const brk = Math.min(60, Math.max(1, s.pomodoro_break_min)) * unit;
  const rounds = Math.min(12, Math.max(1, s.pomodoro_rounds));
  const total = Math.max(1000, timerMs(s.timer_h, s.timer_m, s.timer_s));
  if (!e.timer_running && e.timer_remaining_ms === e.timer_total_ms) e.timer_remaining_ms = total;
  e.timer_total_ms = total;
  const phaseDur = e.pomo_phase === "break" ? e.pomo_break_ms : e.pomo_work_ms;
  if (!e.pomo_running && e.pomo_remaining_ms === phaseDur) {
    e.pomo_remaining_ms = e.pomo_phase === "break" ? brk : work;
  }
  e.pomo_work_ms = work;
  e.pomo_break_ms = brk;
  e.pomo_rounds = rounds;
  if (e.pomo_round > rounds) {
    e.pomo_round = 1;
    e.pomo_phase = "work";
    e.pomo_remaining_ms = work;
    e.pomo_running = false;
    e.pomo_started = false;
    e.pomo_end_ms = null;
    e.pomo_done = false;
  }
}

let lastSnap = "";
function pushState(): T.TimerSnapshot {
  const snap = snapshot();
  const key = JSON.stringify(snap);
  if (key !== lastSnap) {
    lastSnap = key;
    emit("timer-state", snap);
  }
  return snap;
}

function fireEvent(kind: string): void {
  const s = load().settings;
  emit("timer-event", { kind, quiet: isQuietNow(s.quiet_start, s.quiet_end) });
}

function recordWork(minutes: number): void {
  const s = load();
  const date = todayKey();
  const day = s.stats.days[date] || { rounds: 0, minutes: 0 };
  day.rounds += 1;
  day.minutes += Math.max(1, minutes);
  s.stats.days[date] = day;
  save(s);
  emit("stats-changed", s.stats);
}

function mockTick(): void {
  if (!engine) return;
  const e = engine;
  const now = Date.now();
  if (e.timer_running && currentTimerRemaining(e, now) === 0) {
    e.timer_running = false;
    e.timer_started = false;
    e.timer_end_ms = null;
    e.timer_remaining_ms = 0;
    pushState();
    fireEvent("timer_done");
  }
  if (e.pomo_running && currentPomoRemaining(e, now) === 0) {
    if (e.pomo_phase === "work") {
      e.pomo_phase = "break";
      e.pomo_remaining_ms = e.pomo_break_ms;
      e.pomo_end_ms = now + e.pomo_break_ms;
      e.pomo_started = true;
      pushState();
      recordWork(Math.round(e.pomo_work_ms / 60000));
      fireEvent("work_done");
    } else if (e.pomo_round >= e.pomo_rounds) {
      e.pomo_running = false;
      e.pomo_end_ms = null;
      e.pomo_round = 1;
      e.pomo_phase = "work";
      e.pomo_remaining_ms = e.pomo_work_ms;
      e.pomo_started = false;
      e.pomo_done = true;
      pushState();
      fireEvent("pomodoro_done");
    } else {
      e.pomo_round += 1;
      e.pomo_phase = "work";
      e.pomo_remaining_ms = e.pomo_work_ms;
      e.pomo_end_ms = now + e.pomo_work_ms;
      e.pomo_started = true;
      pushState();
      fireEvent("break_done");
    }
  }
  pushState();
}

if (typeof window !== "undefined") {
  window.setInterval(mockTick, 200);
}

function mockPaths(): T.PathsInfo {
  return {
    root_dir: "%APPDATA%\\桌面时钟",
    data_dir: "%APPDATA%\\桌面时钟",
    backups_dir: "%APPDATA%\\桌面时钟\\backups",
    logs_dir: "%APPDATA%\\桌面时钟\\logs",
    program_dir: "%LOCALAPPDATA%\\Programs\\桌面时钟",
    webview_dir: "%LOCALAPPDATA%\\com.deskclock.app",
  };
}

function mockOpen(url: string, name: string, features: string): void {
  if (localStorage.getItem(NO_POPUP) === "1") return;
  window.open(url, name, features);
}

export async function mockInvoke(cmd: string, args: Record<string, any>): Promise<any> {
  const s = load();
  const e = eng();
  switch (cmd) {
    case "bootstrap":
      return {
        settings: s.settings,
        timer: snapshot(),
        stats: s.stats,
        paths: mockPaths(),
        version: "0.1.0",
      } satisfies T.Bootstrap;
    case "get_settings":
      return s.settings;
    case "save_settings": {
      const old = s.settings;
      const next: T.Settings = { ...old, ...args.settings, data_dir: old.data_dir, last_backup: old.last_backup, widget_window: old.widget_window };
      next.opacity = Math.min(1, Math.max(0.35, Number(next.opacity) || 0.95));
      next.font_size = Math.min(140, Math.max(20, Number(next.font_size) || 48));
      next.volume = Math.min(100, Math.max(0, Number.isFinite(Number(next.volume)) ? Number(next.volume) : 70));
      next.sound_file = String(next.sound_file || "").trim();
      next.pomo_task = String(next.pomo_task || "").trim().slice(0, 40);
      next.world_clocks = (next.world_clocks || [])
        .filter((w) => w && String(w.tz || "").trim())
        .slice(0, 8)
        .map((w) => ({ label: String(w.label || "").trim(), tz: String(w.tz).trim() }));
      next.countdown = {
        enabled: !!next.countdown?.enabled,
        label: String(next.countdown?.label || "").trim(),
        date: String(next.countdown?.date || "").trim(),
      };
      s.settings = next;
      save(s);
      applySettings(s.settings);
      emit("settings-changed", s.settings);
      pushState();
      return s.settings;
    }
    case "set_pomo_task": {
      s.settings.pomo_task = String(args.task || "").trim().slice(0, 40);
      save(s);
      emit("settings-changed", s.settings);
      return s.settings;
    }
    case "get_stats":
      return s.stats;
    case "clear_stats":
      s.stats = { days: {} };
      save(s);
      emit("stats-changed", s.stats);
      return s.stats;
    case "read_sound_file":
      return "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=";
    case "get_hotkey_errors":
      return [];
    case "get_timer_state":
      return snapshot();
    case "set_mode": {
      const mode = args.mode === "timer" || args.mode === "pomodoro" ? args.mode : "clock";
      e.mode = mode;
      s.settings.mode = mode;
      save(s);
      pushState();
      return snapshot();
    }
    case "timer_set": {
      const h = Math.min(99, Math.max(0, Number(args.h) || 0));
      const m = Math.min(59, Math.max(0, Number(args.m) || 0));
      const sec = Math.min(59, Math.max(0, Number(args.s) || 0));
      const total = timerMs(h, m, sec);
      if (total === 0) throw new Error("时间不能为 0");
      e.timer_total_ms = total;
      e.timer_remaining_ms = total;
      e.timer_running = false;
      e.timer_started = false;
      e.timer_end_ms = null;
      s.settings.timer_h = h;
      s.settings.timer_m = m;
      s.settings.timer_s = sec;
      save(s);
      emit("settings-changed", s.settings);
      pushState();
      return snapshot();
    }
    case "timer_start":
      if (!e.timer_running) {
        if (e.timer_remaining_ms === 0) e.timer_remaining_ms = e.timer_total_ms;
        if (e.timer_remaining_ms > 0) {
          e.timer_running = true;
          e.timer_started = true;
          e.timer_end_ms = Date.now() + e.timer_remaining_ms;
        }
      }
      pushState();
      return snapshot();
    case "timer_pause":
      if (e.timer_running) {
        e.timer_remaining_ms = currentTimerRemaining(e, Date.now());
        e.timer_running = false;
        e.timer_end_ms = null;
      }
      pushState();
      return snapshot();
    case "timer_toggle":
      if (e.timer_running) {
        e.timer_remaining_ms = currentTimerRemaining(e, Date.now());
        e.timer_running = false;
        e.timer_end_ms = null;
      } else {
        if (e.timer_remaining_ms === 0) e.timer_remaining_ms = e.timer_total_ms;
        e.timer_running = true;
        e.timer_started = true;
        e.timer_end_ms = Date.now() + e.timer_remaining_ms;
      }
      pushState();
      return snapshot();
    case "timer_reset":
      e.timer_running = false;
      e.timer_started = false;
      e.timer_end_ms = null;
      e.timer_remaining_ms = e.timer_total_ms;
      pushState();
      return snapshot();
    case "pomodoro_start":
      if (!e.pomo_running) {
        if (e.pomo_remaining_ms === 0) e.pomo_remaining_ms = e.pomo_phase === "break" ? e.pomo_break_ms : e.pomo_work_ms;
        e.pomo_running = true;
        e.pomo_started = true;
        e.pomo_done = false;
        e.pomo_end_ms = Date.now() + e.pomo_remaining_ms;
      }
      pushState();
      return snapshot();
    case "pomodoro_pause":
      if (e.pomo_running) {
        e.pomo_remaining_ms = currentPomoRemaining(e, Date.now());
        e.pomo_running = false;
        e.pomo_end_ms = null;
      }
      pushState();
      return snapshot();
    case "pomodoro_toggle":
      if (e.pomo_running) {
        e.pomo_remaining_ms = currentPomoRemaining(e, Date.now());
        e.pomo_running = false;
        e.pomo_end_ms = null;
      } else {
        if (e.pomo_remaining_ms === 0) e.pomo_remaining_ms = e.pomo_phase === "break" ? e.pomo_break_ms : e.pomo_work_ms;
        e.pomo_running = true;
        e.pomo_started = true;
        e.pomo_done = false;
        e.pomo_end_ms = Date.now() + e.pomo_remaining_ms;
      }
      pushState();
      return snapshot();
    case "pomodoro_reset":
      e.pomo_running = false;
      e.pomo_started = false;
      e.pomo_end_ms = null;
      e.pomo_round = 1;
      e.pomo_phase = "work";
      e.pomo_remaining_ms = e.pomo_work_ms;
      e.pomo_done = false;
      pushState();
      return snapshot();
    case "pomodoro_skip": {
      const now = Date.now();
      if (e.pomo_phase === "work") {
        e.pomo_phase = "break";
        e.pomo_remaining_ms = e.pomo_break_ms;
      } else if (e.pomo_round >= e.pomo_rounds) {
        e.pomo_running = false;
        e.pomo_end_ms = null;
        e.pomo_round = 1;
        e.pomo_phase = "work";
        e.pomo_remaining_ms = e.pomo_work_ms;
        e.pomo_started = false;
        e.pomo_done = false;
        pushState();
        return snapshot();
      } else {
        e.pomo_round += 1;
        e.pomo_phase = "work";
        e.pomo_remaining_ms = e.pomo_work_ms;
      }
      e.pomo_done = false;
      e.pomo_started = false;
      if (e.pomo_running) {
        e.pomo_started = true;
        e.pomo_end_ms = now + e.pomo_remaining_ms;
      }
      pushState();
      return snapshot();
    }
    case "set_widget_window_state": {
      s.settings.widget_window = args.winState || null;
      save(s);
      return null;
    }
    case "toggle_widget":
      s.visible = !s.visible;
      save(s);
      return s.visible;
    case "show_widget":
      s.visible = true;
      save(s);
      return null;
    case "hide_widget":
      s.visible = false;
      save(s);
      return null;
    case "open_settings":
      mockOpen("/?view=settings", "settings", "width=860,height=700");
      return null;
    case "window_ready":
      return null;
    case "set_data_dir":
      throw new Error("浏览器预览不支持修改数据目录");
    case "data_usage": {
      const raw = JSON.stringify(s);
      const backups = s.settings.last_backup ? 1 : 0;
      return {
        paths: mockPaths(),
        data_bytes: raw.length + backups * 1024,
        settings_bytes: raw.length,
        backups_bytes: backups * 1024,
        backup_count: backups,
        webview_bytes: 0,
        program_bytes: 0,
      } satisfies T.DataUsage;
    }
    case "backup_now":
      s.settings.last_backup = nowIso();
      save(s);
      emit("data-changed");
      return "（浏览器预览）备份已完成";
    case "clear_backups":
      s.settings.last_backup = null;
      save(s);
      emit("data-changed");
      return null;
    case "clear_webview_cache":
      return 0;
    case "open_folder":
      return null;
    case "export_all":
      return "桌面时钟-导出.zip";
    case "import_path":
      return { imported: 0, skipped: 0 } satisfies T.ImportResult;
    case "open_url":
      window.open(args.url, "_blank", "noopener");
      return null;
    case "quit_app":
    case "uninstall_app":
      return null;
    default:
      throw new Error(`mock 未实现命令：${cmd}`);
  }
}
