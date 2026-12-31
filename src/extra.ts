import type { Countdown, Stats, WorldClock } from "./types";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** 按 IANA 时区显示 HH:mm，时区无效返回 "--:--" */
export function formatWorldTime(tz: string, now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("zh-CN", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const h = parts.find((p) => p.type === "hour")?.value;
    const m = parts.find((p) => p.type === "minute")?.value;
    if (!h || !m) return "--:--";
    return `${h === "24" ? "00" : h}:${m}`;
  } catch {
    return "--:--";
  }
}

/** 世界时钟一行文字：东京 13:05 · 伦敦 04:05 */
export function worldClocksText(list: WorldClock[], now: Date = new Date()): string {
  return (list || [])
    .filter((w) => w && w.tz && w.tz.trim())
    .map((w) => `${(w.label || w.tz).trim()} ${formatWorldTime(w.tz.trim(), now)}`)
    .join("  ·  ");
}

/** 距目标日期的天数：0 = 今天，正数 = 还有 N 天，负数 = 已过 N 天 */
export function daysUntil(date: string, now: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((date || "").trim());
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (isNaN(target.getTime())) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function countdownText(c: Countdown, now: Date = new Date()): string {
  if (!c || !c.enabled || !c.date) return "";
  const days = daysUntil(c.date, now);
  if (days === null) return "";
  const label = (c.label || "").trim() || "倒数日";
  if (days === 0) return `${label} · 今天`;
  if (days > 0) return `${label} · 还有 ${days} 天`;
  return `${label} · 已过 ${-days} 天`;
}

export function todayKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export interface DayBar {
  date: string;
  label: string;
  rounds: number;
  minutes: number;
}

/** 最近 n 天（含今天，时间升序），用于设置页柱状图 */
export function recentDays(stats: Stats | null, n: number, now: Date = new Date()): DayBar[] {
  const out: DayBar[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const day = stats?.days?.[date] || { rounds: 0, minutes: 0 };
    out.push({ date, label: `${d.getMonth() + 1}/${d.getDate()}`, rounds: day.rounds, minutes: day.minutes });
  }
  return out;
}
