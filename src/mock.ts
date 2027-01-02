import { todayKey } from "./extra";
import { isQuietNow } from "./quiet";
import type * as T from "./types";

const KEY = "deskclock-mock-v1";
const NO_POPUP = "deskclock-mock-no-popup";

interface MockStore {
  settings: T.Settings;
  visible: boolean;
  stats: T.Stats;
  aiHistory: T.AiHistoryEntry[];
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
    pomodoro_long_break_min: 15,
    pomodoro_long_interval: 4,
    pomodoro_auto_next: true,
    pomodoro_warn: true,
    breath_guide: true,
    daily_goal_min: 0,
    timer_countup: false,
    countdowns: [],
    sound: true,
    sound_file: "",
    volume: 70,
    quiet_start: "22:00",
    quiet_end: "08:00",
    notify: true,
    world_clocks: [],
    countdown: { enabled: false, label: "", date: "", yearly: false },
    data_dir: "",
    backup_keep: 10,
    last_backup: null,
    widget_window: null,
    mode: "clock",
    ai: { enabled: true, mode: "standard", base_url: "", model: "", api_key: "" },
    bg_noise: "none",
    bg_noise_volume: 50,
    hourly_chime: false,
    auto_quiet: false,
    pomo_tasks: [],
    pomo_templates: [],
  };
}

function normalizeAiMode(m: any): T.AiSettings["mode"] {
  return m === "fast" || m === "precise" ? m : "standard";
}

const AI_BASE_URL_ERROR = "接口地址需使用 https://（本机调试可用 http://localhost 或 http://127.0.0.1）";
const AI_DISABLED_ERROR = "智能增强未开启，请先到设置里开启";
const AI_BUILTIN_BASE = "https://spark-api-open.xf-yun.com/v1";
const AI_MODEL_MISSING_ERROR = "自定义接口地址时请填写模型名（使用内置模型请留空地址）";
const AI_KEY_MISSING_ERROR = "自定义接口地址时必须填写自己的 API 密钥（使用内置模型请留空地址）";
const HOTKEY_EMPTY_ERROR = "热键不能为空";

function aiCharLen(s: string): number {
  return Array.from(s).length;
}

function truncateChars(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max).join("") : s;
}

function normalizeCountdowns(raw: any, legacy?: T.Countdown): T.Countdown[] {
  let list: T.Countdown[] = Array.isArray(raw)
    ? raw
        .filter((c) => c && typeof c === "object")
        .map((c) => ({
          enabled: !!c.enabled,
          label: truncateChars(String(c.label || "").trim(), 24),
          date: String(c.date || "").trim(),
          yearly: !!c.yearly,
        }))
    : [];
  if (!list.length && legacy && legacy.enabled && String(legacy.date || "").trim()) {
    list = [
      {
        enabled: true,
        label: truncateChars(String(legacy.label || "").trim(), 24),
        date: String(legacy.date).trim(),
        yearly: !!legacy.yearly,
      },
    ];
  }
  return list.slice(0, 8);
}

function isBuiltinAi(ai: T.AiSettings): boolean {
  return !ai.base_url || ai.base_url === AI_BUILTIN_BASE;
}

function validAiBaseUrl(base: string): boolean {
  if (!base) return true;
  if (base.startsWith("https://")) return true;
  for (const prefix of ["http://localhost", "http://127.0.0.1"]) {
    if (base.startsWith(prefix)) {
      const rest = base.slice(prefix.length);
      if (!rest || rest.startsWith("/") || rest.startsWith(":")) return true;
    }
  }
  return false;
}

function normalizeAi(raw: any): T.AiSettings {
  const a = raw && typeof raw === "object" ? raw : {};
  return {
    enabled: a.enabled !== false,
    mode: normalizeAiMode(a.mode),
    base_url: String(a.base_url || "").trim().replace(/\/+$/, ""),
    model: String(a.model || "").trim(),
    api_key: String(a.api_key || "").trim(),
  };
}

function load(): MockStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockStore>;
      const merged = { ...defaultSettings(), ...(parsed.settings || {}) };
      merged.ai = normalizeAi(parsed.settings?.ai);
      merged.countdowns = normalizeCountdowns(merged.countdowns, merged.countdown);
      return {
        settings: merged,
        visible: parsed.visible !== false,
        stats: parsed.stats && parsed.stats.days ? parsed.stats : { days: {} },
        aiHistory: Array.isArray(parsed.aiHistory) ? parsed.aiHistory : [],
      };
    }
  } catch {
    /* ignore */
  }
  const s: MockStore = { settings: defaultSettings(), visible: true, stats: { days: {} }, aiHistory: [] };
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
  timer_countup: boolean;
  timer_end_ms: number | null;
  pomo_work_ms: number;
  pomo_break_ms: number;
  pomo_long_break_ms: number;
  pomo_long_interval: number;
  pomo_auto_next: boolean;
  pomo_warn: boolean;
  pomo_warned: boolean;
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
  const longBrk = Math.min(120, Math.max(1, s.pomodoro_long_break_min ?? 15)) * unit;
  const total = Math.max(1000, timerMs(s.timer_h, s.timer_m, s.timer_s));
  const countup = !!s.timer_countup;
  return {
    mode: s.mode === "timer" || s.mode === "pomodoro" ? s.mode : "clock",
    timer_total_ms: total,
    timer_remaining_ms: countup ? 0 : total,
    timer_running: false,
    timer_started: false,
    timer_countup: countup,
    timer_end_ms: null,
    pomo_work_ms: work,
    pomo_break_ms: brk,
    pomo_long_break_ms: longBrk,
    pomo_long_interval: Math.min(12, Math.max(0, s.pomodoro_long_interval ?? 4)),
    pomo_auto_next: s.pomodoro_auto_next !== false,
    pomo_warn: s.pomodoro_warn !== false,
    pomo_warned: false,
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
  if (!e.timer_running || e.timer_end_ms == null) return e.timer_remaining_ms;
  return e.timer_countup ? Math.max(0, now - e.timer_end_ms) : Math.max(0, e.timer_end_ms - now);
}

function currentPomoRemaining(e: MockEngine, now: number): number {
  return e.pomo_running && e.pomo_end_ms != null ? Math.max(0, e.pomo_end_ms - now) : e.pomo_remaining_ms;
}

function pomoBreakFor(e: MockEngine, round: number): number {
  return e.pomo_long_interval > 0 && round > 0 && round % e.pomo_long_interval === 0
    ? Math.max(e.pomo_long_break_ms, e.pomo_break_ms)
    : e.pomo_break_ms;
}

function pomoPhaseMs(e: MockEngine): number {
  return e.pomo_phase === "break" ? pomoBreakFor(e, e.pomo_round) : e.pomo_work_ms;
}

function pomoIsLong(e: MockEngine): boolean {
  return e.pomo_long_interval > 0 && e.pomo_round > 0 && e.pomo_round % e.pomo_long_interval === 0;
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
    timer_countup: e.timer_countup,
    pomo_work_ms: e.pomo_work_ms,
    pomo_break_ms: e.pomo_break_ms,
    pomo_long_break_ms: e.pomo_long_break_ms,
    pomo_long_interval: e.pomo_long_interval,
    pomo_rounds: e.pomo_rounds,
    pomo_round: e.pomo_round,
    pomo_phase: e.pomo_phase,
    pomo_long_break: e.pomo_phase === "break" && pomoIsLong(e),
    pomo_auto_next: e.pomo_auto_next,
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
  const longBrk = Math.min(120, Math.max(1, s.pomodoro_long_break_min ?? 15)) * unit;
  const longIv = Math.min(12, Math.max(0, s.pomodoro_long_interval ?? 4));
  const rounds = Math.min(12, Math.max(1, s.pomodoro_rounds));
  const total = Math.max(1000, timerMs(s.timer_h, s.timer_m, s.timer_s));
  const countup = !!s.timer_countup;
  const wasCountup = e.timer_countup;
  if (!e.timer_running && e.timer_remaining_ms === e.timer_total_ms) e.timer_remaining_ms = countup ? 0 : total;
  e.timer_total_ms = total;
  e.timer_countup = countup;
  if (wasCountup !== countup && !e.timer_running) {
    e.timer_started = false;
    e.timer_end_ms = null;
    e.timer_remaining_ms = countup ? 0 : total;
  }
  const phaseMs = pomoPhaseMs({ ...e, pomo_long_interval: e.pomo_long_interval, pomo_long_break_ms: e.pomo_long_break_ms });
  if (!e.pomo_running && e.pomo_remaining_ms === phaseMs) {
    e.pomo_remaining_ms = e.pomo_phase === "break" ? pomoBreakFor({ ...e, pomo_long_interval: longIv, pomo_long_break_ms: longBrk }, e.pomo_round) : work;
  }
  e.pomo_work_ms = work;
  e.pomo_break_ms = brk;
  e.pomo_long_break_ms = longBrk;
  e.pomo_long_interval = longIv;
  e.pomo_auto_next = s.pomodoro_auto_next !== false;
  e.pomo_warn = s.pomodoro_warn !== false;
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
  if (!e.timer_countup && e.timer_running && currentTimerRemaining(e, now) === 0) {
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
      e.pomo_remaining_ms = pomoBreakFor(e, e.pomo_round);
      e.pomo_warned = false;
      if (e.pomo_auto_next) {
        e.pomo_end_ms = now + e.pomo_remaining_ms;
        e.pomo_started = true;
      } else {
        e.pomo_running = false;
        e.pomo_end_ms = null;
        e.pomo_started = false;
      }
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
      e.pomo_warned = false;
      if (e.pomo_auto_next) {
        e.pomo_end_ms = now + e.pomo_work_ms;
        e.pomo_started = true;
      } else {
        e.pomo_running = false;
        e.pomo_end_ms = null;
        e.pomo_started = false;
      }
      pushState();
      fireEvent("break_done");
    }
  } else if (e.pomo_running && e.pomo_warn && !e.pomo_warned) {
    const rem = currentPomoRemaining(e, now);
    if (pomoPhaseMs(e) > 60000 && rem > 0 && rem <= 60000) {
      e.pomo_warned = true;
      fireEvent("pomo_warn");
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

// ---------- 模拟 智能增强 ----------
const AI_CITY_TZ: Record<string, string> = {
  东京: "Asia/Tokyo",
  纽约: "America/New_York",
  伦敦: "Europe/London",
  巴黎: "Europe/Paris",
  洛杉矶: "America/Los_Angeles",
  旧金山: "America/Los_Angeles",
  芝加哥: "America/Chicago",
  多伦多: "America/Toronto",
  悉尼: "Australia/Sydney",
  首尔: "Asia/Seoul",
  新加坡: "Asia/Singapore",
  香港: "Asia/Hong_Kong",
  上海: "Asia/Shanghai",
  北京: "Asia/Shanghai",
  迪拜: "Asia/Dubai",
  柏林: "Europe/Berlin",
  莫斯科: "Europe/Moscow",
  奥克兰: "Pacific/Auckland",
  圣保罗: "America/Sao_Paulo",
};

function mockDurationFromText(text: string): string {
  const h = /(\d+)\s*(?:个)?\s*(?:小时|钟头|h)/i.exec(text);
  const m = /(\d+)\s*(?:个)?\s*(?:分钟|分|m)(?![a-z])/i.exec(text);
  const s = /(\d+)\s*(?:秒|s)(?![a-z])/i.exec(text);
  const parts: string[] = [];
  if (h) parts.push(`${h[1]}h`);
  if (m) parts.push(`${m[1]}m`);
  if (s) parts.push(`${s[1]}s`);
  return parts.length ? parts.join("") : "25m";
}

function mockAiPlan(instruction: string, ai: T.AiSettings): T.AiPlan {
  const text = instruction.trim();
  const mode = normalizeAiMode(ai.mode);
  let choice = "timer";
  let plan = "timer 25m";
  if (/番茄|专注/.test(text)) {
    choice = "pomodoro";
    const taskMatch = /任务[：:是为]?\s*([^\s，。,；;]+)/.exec(text);
    const task = (taskMatch ? taskMatch[1] : "专注").slice(0, 40);
    const lines = [`pomodoro work=25 break=5 rounds=4 task="${task}"`];
    if (/开始|启动/.test(text)) {
      lines.unshift("mode pomodoro");
      lines.push("pomodoro_start");
    }
    plan = lines.join("\n");
  } else if (/清空.*世界时钟|清除.*世界时钟/.test(text)) {
    choice = "world";
    plan = "world_clear";
  } else if (/世界时钟|时区/.test(text) || Object.keys(AI_CITY_TZ).some((c) => text.includes(c))) {
    choice = "world";
    const cities = Object.keys(AI_CITY_TZ).filter((c) => text.includes(c));
    const picked = cities.length ? cities : ["东京"];
    plan = picked.map((c) => `world_add "${c}" tz="${AI_CITY_TZ[c]}"`).join("\n");
  } else if (/倒数|倒数日|还有几天|还有多少天/.test(text)) {
    choice = "countdown";
    const dateMatch = /(\d{4}-\d{1,2}-\d{1,2})/.exec(text);
    const date = dateMatch ? dateMatch[1] : "2027-02-06";
    const label = text.includes("春节") ? "春节" : text.includes("元旦") ? "元旦" : "目标日";
    plan = `countdown "${label}" date="${date}"`;
  } else if (/切换|模式/.test(text)) {
    choice = "mode";
    const target = /番茄|专注/.test(text) ? "pomodoro" : /计时|定时/.test(text) ? "timer" : "clock";
    plan = `mode ${target}`;
  } else if (/计时|定时|分钟|小时|秒/.test(text)) {
    choice = "timer";
    plan = `timer ${mockDurationFromText(text)}`;
  } else {
    choice = "timer";
    plan = "timer 25m";
  }
  const review =
    mode === "fast"
      ? "快速模式，未做复核。"
      : mode === "precise"
        ? "精准模式，已复核。"
        : "标准模式，已复核。";
  const chooseRounds = 1;
  const rounds = (mode === "fast" ? 1 : mode === "precise" ? 3 : 2) + chooseRounds;
  return { mode, plan, review, authorized: true, rounds, choice };
}

function mockLocalTime(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function dslTokens(line: string): string[] {
  const tokens: string[] = [];
  let cur = "";
  let started = false;
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (!quoted && /\s/.test(ch)) {
      if (started) {
        tokens.push(cur);
        cur = "";
        started = false;
      }
      continue;
    }
    started = true;
    if (ch === '"') {
      quoted = !quoted;
      continue;
    }
    if (quoted && ch === "\\" && i + 1 < line.length) {
      const nxt = line[++i];
      cur += nxt === "n" ? "\n" : nxt === "t" ? "\t" : nxt;
      continue;
    }
    cur += ch;
  }
  if (started) tokens.push(cur);
  return tokens;
}

function mockParseDuration(raw: string): number {
  let total = 0;
  let matched = false;
  const re = /(\d+)([hms])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    matched = true;
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    total += n * (unit === "h" ? 3600 : unit === "m" ? 60 : 1);
  }
  if (!matched || total <= 0 || total > 23 * 3600 + 59 * 60 + 59) {
    throw new Error("时间格式不对，例如 25m、90s、1h30m");
  }
  return total;
}

function mockHumanDuration(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} 小时`);
  if (m) parts.push(`${m} 分钟`);
  if (s) parts.push(`${s} 秒`);
  return parts.length ? parts.join(" ") : "0 秒";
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
        version: "0.1.1",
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
      next.pomo_task = truncateChars(String(next.pomo_task || "").trim(), 40);
      next.daily_goal_min = Math.min(1440, Math.max(0, Math.round(Number(next.daily_goal_min) || 0)));
      next.breath_guide = next.breath_guide !== false;
      next.world_clocks = (next.world_clocks || [])
        .filter((w) => w && String(w.tz || "").trim())
        .slice(0, 8)
        .map((w) => ({ label: truncateChars(String(w.label || "").trim(), 24), tz: String(w.tz).trim() }));
      next.pomo_templates = (Array.isArray(next.pomo_templates) ? next.pomo_templates : [])
        .map((t) => ({
          name: truncateChars(String(t?.name || "").trim(), 20),
          items: (Array.isArray(t?.items) ? t.items : [])
            .map((i: any) => ({
              title: truncateChars(String(i?.title || "").trim(), 40),
              est: Math.min(20, Math.max(1, Math.round(Number(i?.est) || 1))),
            }))
            .filter((i) => i.title)
            .slice(0, 12),
        }))
        .filter((t) => t.name && t.items.length)
        .slice(0, 8);
      next.countdowns = normalizeCountdowns(next.countdowns, next.countdown);
      next.countdown = next.countdowns[0]
        ? { ...next.countdowns[0] }
        : { enabled: false, label: "", date: "", yearly: false };
      next.backup_keep = Math.min(100, Math.max(1, Number(next.backup_keep) || 10));
      next.ai = normalizeAi(args.settings?.ai ?? old.ai);
      if (!validAiBaseUrl(next.ai.base_url)) throw new Error(AI_BASE_URL_ERROR);
      if (aiCharLen(next.ai.base_url) > 300) throw new Error("接口地址太长");
      if (aiCharLen(next.ai.model) > 60) throw new Error("模型名最多 60 个字符");
      if (aiCharLen(next.ai.api_key) > 200) throw new Error("密钥太长");
      if (!isBuiltinAi(next.ai)) {
        if (!next.ai.api_key) throw new Error(AI_KEY_MISSING_ERROR);
        if (!next.ai.model) throw new Error(AI_MODEL_MISSING_ERROR);
      }
      next.hotkey_toggle = String(next.hotkey_toggle ?? "").trim();
      next.hotkey_pomodoro = String(next.hotkey_pomodoro ?? "").trim();
      if (!next.hotkey_toggle || !next.hotkey_pomodoro) throw new Error(HOTKEY_EMPTY_ERROR);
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
    case "record_manual": {
      const date = String(args.date || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("日期格式应为 YYYY-MM-DD");
      const minutes = Math.min(600, Math.max(1, Math.round(Number(args.minutes) || 1)));
      const day = s.stats.days[date] || { rounds: 0, minutes: 0 };
      day.rounds += 1;
      day.minutes += minutes;
      s.stats.days[date] = day;
      save(s);
      emit("stats-changed", s.stats);
      return s.stats;
    }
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
        if (e.timer_countup) {
          e.timer_running = true;
          e.timer_started = true;
          e.timer_end_ms = Date.now() - e.timer_remaining_ms;
        } else {
          if (e.timer_remaining_ms === 0) e.timer_remaining_ms = e.timer_total_ms;
          if (e.timer_remaining_ms > 0) {
            e.timer_running = true;
            e.timer_started = true;
            e.timer_end_ms = Date.now() + e.timer_remaining_ms;
          }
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
      } else if (e.timer_countup) {
        e.timer_running = true;
        e.timer_started = true;
        e.timer_end_ms = Date.now() - e.timer_remaining_ms;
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
      e.timer_remaining_ms = e.timer_countup ? 0 : e.timer_total_ms;
      pushState();
      return snapshot();
    case "pomodoro_start":
      if (!e.pomo_running) {
        if (e.pomo_remaining_ms === 0) { e.pomo_remaining_ms = pomoPhaseMs(e); e.pomo_warned = false; }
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
        if (e.pomo_remaining_ms === 0) { e.pomo_remaining_ms = pomoPhaseMs(e); e.pomo_warned = false; }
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
      e.pomo_warned = false;
      pushState();
      return snapshot();
    case "pomodoro_skip": {
      const now = Date.now();
      if (e.pomo_phase === "work") {
        e.pomo_phase = "break";
        e.pomo_remaining_ms = pomoBreakFor(e, e.pomo_round);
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
      e.pomo_warned = false;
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
      const bytes = new TextEncoder().encode(JSON.stringify(s)).length;
      const backups = s.settings.last_backup ? 1 : 0;
      return {
        paths: mockPaths(),
        data_bytes: bytes + backups * 1024,
        settings_bytes: bytes,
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
    case "ai_plan_clock": {
      const instruction = String(args.instruction || "").trim();
      if (!instruction) throw new Error("请输入指令");
      if (aiCharLen(instruction) > 500) throw new Error("指令太长，最多 500 个字");
      if (!s.settings.ai.enabled) throw new Error(AI_DISABLED_ERROR);
      return mockAiPlan(instruction, s.settings.ai);
    }
    case "ai_apply_clock": {
      const planArg = args.plan;
      const planText = typeof planArg === "string" ? planArg : String(planArg?.plan || "");
      const planMeta: Partial<T.AiPlan> = typeof planArg === "string" ? {} : planArg || {};
      const lines = planText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"));
      if (!lines.length) throw new Error("计划里没有可执行的操作");
      const undoData = {
        mode: s.settings.mode,
        timer_h: s.settings.timer_h,
        timer_m: s.settings.timer_m,
        timer_s: s.settings.timer_s,
        pomodoro_work_min: s.settings.pomodoro_work_min,
        pomodoro_break_min: s.settings.pomodoro_break_min,
        pomodoro_rounds: s.settings.pomodoro_rounds,
        pomo_task: s.settings.pomo_task,
        pomodoro_long_break_min: s.settings.pomodoro_long_break_min,
        pomodoro_long_interval: s.settings.pomodoro_long_interval,
        pomodoro_auto_next: s.settings.pomodoro_auto_next,
        pomodoro_warn: s.settings.pomodoro_warn,
        timer_countup: s.settings.timer_countup,
        world_clocks: JSON.parse(JSON.stringify(s.settings.world_clocks || [])),
        countdown: { ...s.settings.countdown },
        countdowns: JSON.parse(JSON.stringify(s.settings.countdowns || [])),
        timer: {
          mode: e.mode,
          timer_running: e.timer_running,
          timer_started: e.timer_started,
          pomo_running: e.pomo_running,
          pomo_started: e.pomo_started,
          pomo_task: s.settings.pomo_task,
        },
      };
      const messages: string[] = [];
      let settingsChanged = false;
      for (const line of lines) {
        const toks = dslTokens(line);
        const op = toks.shift() || "";
        const pos: string[] = [];
        const kv: Record<string, string> = {};
        for (const t of toks) {
          const eq = t.indexOf("=");
          if (eq > 0) kv[t.slice(0, eq)] = t.slice(eq + 1);
          else pos.push(t);
        }
        switch (op) {
          case "mode": {
            const mode = pos[0] === "timer" || pos[0] === "pomodoro" ? pos[0] : "clock";
            e.mode = mode;
            s.settings.mode = mode;
            settingsChanged = true;
            messages.push(`已切换到${mode === "timer" ? "计时器" : mode === "pomodoro" ? "番茄钟" : "时钟"}模式`);
            break;
          }
          case "timer": {
            const secs = mockParseDuration(pos[0] || "");
            e.timer_total_ms = secs * 1000;
            e.timer_remaining_ms = secs * 1000;
            e.timer_running = false;
            e.timer_started = false;
            e.timer_end_ms = null;
            s.settings.timer_h = Math.floor(secs / 3600);
            s.settings.timer_m = Math.floor((secs % 3600) / 60);
            s.settings.timer_s = secs % 60;
            settingsChanged = true;
            messages.push(`计时器已设为 ${mockHumanDuration(secs)}`);
            break;
          }
          case "timer_start": {
            if (!e.timer_running) {
              if (e.timer_countup) {
                e.timer_running = true;
                e.timer_started = true;
                e.timer_end_ms = Date.now() - e.timer_remaining_ms;
              } else {
                if (e.timer_remaining_ms === 0) e.timer_remaining_ms = e.timer_total_ms;
                if (e.timer_remaining_ms > 0) {
                  e.timer_running = true;
                  e.timer_started = true;
                  e.timer_end_ms = Date.now() + e.timer_remaining_ms;
                }
              }
            }
            messages.push("计时器已开始");
            break;
          }
          case "timer_pause": {
            if (e.timer_running) {
              e.timer_remaining_ms = currentTimerRemaining(e, Date.now());
              e.timer_running = false;
              e.timer_end_ms = null;
            }
            messages.push("计时器已暂停");
            break;
          }
          case "timer_reset": {
            e.timer_running = false;
            e.timer_started = false;
            e.timer_end_ms = null;
            e.timer_remaining_ms = e.timer_countup ? 0 : e.timer_total_ms;
            messages.push("计时器已重置");
            break;
          }
          case "pomodoro": {
            if (kv.work !== undefined) s.settings.pomodoro_work_min = Math.min(180, Math.max(1, Number(kv.work) || 25));
            if (kv.break !== undefined) s.settings.pomodoro_break_min = Math.min(60, Math.max(1, Number(kv.break) || 5));
            if (kv.long !== undefined) s.settings.pomodoro_long_break_min = Math.min(120, Math.max(1, Number(kv.long) || 15));
            if (kv.every !== undefined) s.settings.pomodoro_long_interval = Math.min(12, Math.max(0, Number(kv.every) || 4));
            if (kv.rounds !== undefined) s.settings.pomodoro_rounds = Math.min(12, Math.max(1, Number(kv.rounds) || 4));
            if (kv.task !== undefined) s.settings.pomo_task = truncateChars(kv.task.trim(), 40);
            applySettings(s.settings);
            settingsChanged = true;
            messages.push("番茄钟参数已更新");
            break;
          }
          case "pomodoro_start": {
            if (!e.pomo_running) {
              if (e.pomo_remaining_ms === 0) { e.pomo_remaining_ms = pomoPhaseMs(e); e.pomo_warned = false; }
              e.pomo_running = true;
              e.pomo_started = true;
              e.pomo_done = false;
              e.pomo_end_ms = Date.now() + e.pomo_remaining_ms;
            }
            messages.push("番茄钟已开始");
            break;
          }
          case "pomodoro_pause": {
            if (e.pomo_running) {
              e.pomo_remaining_ms = currentPomoRemaining(e, Date.now());
              e.pomo_running = false;
              e.pomo_end_ms = null;
            }
            messages.push("番茄钟已暂停");
            break;
          }
          case "pomodoro_reset": {
            e.pomo_running = false;
            e.pomo_started = false;
            e.pomo_end_ms = null;
            e.pomo_round = 1;
            e.pomo_phase = "work";
            e.pomo_remaining_ms = e.pomo_work_ms;
            e.pomo_done = false;
            messages.push("番茄钟已重置");
            break;
          }
          case "pomodoro_skip": {
            const now = Date.now();
            if (e.pomo_phase === "work") {
              e.pomo_phase = "break";
              e.pomo_remaining_ms = pomoBreakFor(e, e.pomo_round);
            } else if (e.pomo_round >= e.pomo_rounds) {
              e.pomo_running = false;
              e.pomo_end_ms = null;
              e.pomo_round = 1;
              e.pomo_phase = "work";
              e.pomo_remaining_ms = e.pomo_work_ms;
              e.pomo_started = false;
              e.pomo_done = false;
            } else {
              e.pomo_round += 1;
              e.pomo_phase = "work";
              e.pomo_remaining_ms = e.pomo_work_ms;
            }
            if (e.pomo_phase === "break" || e.pomo_round > 1) {
              e.pomo_done = false;
              e.pomo_started = false;
              if (e.pomo_running) {
                e.pomo_started = true;
                e.pomo_end_ms = now + e.pomo_remaining_ms;
              }
            }
            messages.push("番茄钟已跳到下一阶段");
            break;
          }
          case "world_add": {
            const label = truncateChars((pos[0] || "").trim(), 24);
            const tz = (kv.tz || "").trim();
            if (!label || !tz) throw new Error("world_add 参数不完整");
            const idx = s.settings.world_clocks.findIndex(
              (w) => w.label === label || w.tz.toLowerCase() === tz.toLowerCase(),
            );
            if (idx >= 0) {
              s.settings.world_clocks[idx] = { label, tz };
            } else {
              if (s.settings.world_clocks.length >= 8) throw new Error("最多 8 个世界时钟");
              s.settings.world_clocks.push({ label, tz });
            }
            settingsChanged = true;
            messages.push(`已添加世界时钟：${label}（${tz}）`);
            break;
          }
          case "world_remove": {
            const key = (pos[0] || "").trim();
            const before = s.settings.world_clocks.length;
            s.settings.world_clocks = s.settings.world_clocks.filter(
              (w) => w.label !== key && w.tz.toLowerCase() !== key.toLowerCase(),
            );
            if (s.settings.world_clocks.length === before) throw new Error(`找不到世界时钟：${key}`);
            settingsChanged = true;
            messages.push(`已移除世界时钟：${key}`);
            break;
          }
          case "world_clear": {
            s.settings.world_clocks = [];
            settingsChanged = true;
            messages.push("世界时钟已清空");
            break;
          }
          case "countdown": {
            const label = truncateChars((pos[0] || "").trim(), 24);
            const dm = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec((kv.date || "").trim());
            if (!label || !dm) throw new Error("countdown 参数不完整或日期格式不对");
            const date = `${dm[1]}-${String(Number(dm[2])).padStart(2, "0")}-${String(Number(dm[3])).padStart(2, "0")}`;
            s.settings.countdown = { enabled: true, label, date };
            settingsChanged = true;
            messages.push(`倒数日已设为：${label}（${date}）`);
            break;
          }
          case "countdown_off": {
            s.settings.countdown = { ...s.settings.countdown, enabled: false };
            settingsChanged = true;
            messages.push("倒数日已关闭");
            break;
          }
          default:
            throw new Error(`不认识的操作：${op}`);
        }
      }
      if (settingsChanged) {
        applySettings(s.settings);
      }
      const historyId = `h-${Date.now()}`;
      const entry: T.AiHistoryEntry = {
        id: historyId,
        at: mockLocalTime(),
        instruction: truncateChars(String(args.instruction || "").trim(), 500),
        mode: String(planMeta.mode || s.settings.ai.mode || "standard"),
        plan: planText,
        review: String(planMeta.review || ""),
        authorized: planMeta.authorized !== false,
        rounds: Number(planMeta.rounds) || 0,
        choice: String(planMeta.choice || ""),
        messages: messages.slice(),
        undoable: true,
        undone: false,
        undo_note: "",
        undo_data: JSON.stringify(undoData),
      };
      s.aiHistory = [entry, ...(s.aiHistory || [])].slice(0, 100);
      save(s);
      if (settingsChanged) emit("settings-changed", s.settings);
      pushState();
      return { messages, history_id: historyId } satisfies T.AiApplyResult;
    }
    case "ai_history_list":
      return (s.aiHistory || []).slice() satisfies T.AiHistoryEntry[];
    case "ai_history_undo": {
      const id = String(args.id || "");
      const list = s.aiHistory || [];
      const entry = list.find((x) => x.id === id);
      if (!entry) throw new Error("找不到这条操作记录");
      if (entry.undone) throw new Error("这条记录已经撤回过了");
      if (!entry.undoable) throw new Error("这条记录不支持撤回");
      let undo: any;
      try {
        undo = JSON.parse(entry.undo_data || "{}");
      } catch {
        throw new Error("撤回数据损坏，无法撤回");
      }
      s.settings.mode = undo.mode === "timer" || undo.mode === "pomodoro" ? undo.mode : "clock";
      s.settings.timer_h = Math.min(99, Math.max(0, Number(undo.timer_h) || 0));
      s.settings.timer_m = Math.min(59, Math.max(0, Number(undo.timer_m) || 0));
      s.settings.timer_s = Math.min(59, Math.max(0, Number(undo.timer_s) || 0));
      s.settings.pomodoro_work_min = Math.min(180, Math.max(1, Number(undo.pomodoro_work_min) || 25));
      s.settings.pomodoro_break_min = Math.min(60, Math.max(1, Number(undo.pomodoro_break_min) || 5));
      s.settings.pomodoro_rounds = Math.min(12, Math.max(1, Number(undo.pomodoro_rounds) || 4));
      s.settings.pomo_task = truncateChars(String(undo.pomo_task || "").trim(), 40);
      s.settings.world_clocks = Array.isArray(undo.world_clocks)
        ? undo.world_clocks
            .filter((w: any) => w && String(w.tz || "").trim())
            .slice(0, 8)
            .map((w: any) => ({ label: truncateChars(String(w.label || "").trim(), 24), tz: String(w.tz).trim() }))
        : [];
      s.settings.countdown = {
        enabled: !!undo.countdown?.enabled,
        label: truncateChars(String(undo.countdown?.label || "").trim(), 24),
        date: String(undo.countdown?.date || "").trim(),
      };
      e.mode = s.settings.mode;
      applySettings(s.settings);
      e.timer_total_ms = Math.max(1000, timerMs(s.settings.timer_h, s.settings.timer_m, s.settings.timer_s));
      e.timer_remaining_ms = e.timer_total_ms;
      e.timer_running = false;
      e.timer_started = false;
      e.timer_end_ms = null;
      e.pomo_round = 1;
      e.pomo_phase = "work";
      e.pomo_remaining_ms = e.pomo_work_ms;
      e.pomo_running = false;
      e.pomo_started = false;
      e.pomo_end_ms = null;
      e.pomo_done = false;
      const wasTimerRunning = !!undo.timer?.timer_running;
      const wasPomoRunning = !!undo.timer?.pomo_running;
      const now = Date.now();
      if (wasTimerRunning) {
        e.timer_running = true;
        e.timer_started = true;
        e.timer_end_ms = now + e.timer_remaining_ms;
      }
      if (wasPomoRunning) {
        e.pomo_running = true;
        e.pomo_started = true;
        e.pomo_done = false;
        e.pomo_end_ms = now + e.pomo_remaining_ms;
      }
      let msg = "已撤回：设置已恢复，计时进度已重置";
      if (wasTimerRunning || wasPomoRunning) msg += "，运行中的计时 / 番茄已重新开始";
      entry.undone = true;
      entry.undo_note = msg;
      save(s);
      emit("settings-changed", s.settings);
      pushState();
      return msg;
    }
    case "quit_app":
    case "uninstall_app":
      return null;
    default:
      throw new Error(`mock 未实现命令：${cmd}`);
  }
}
