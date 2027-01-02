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

/** 距目标日期的天数：0 = 今天，正数 = 还有 N 天，负数 = 已过 N 天；yearly 时取今年或明年的同月同日 */
export function daysUntil(date: string, now: Date = new Date(), yearly = false): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((date || "").trim());
  if (!m) return null;
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  let target = new Date(Number(m[1]), month, day);
  if (isNaN(target.getTime())) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (yearly) {
    target = new Date(now.getFullYear(), month, day);
    if (target.getTime() < today.getTime()) target = new Date(now.getFullYear() + 1, month, day);
  }
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function countdownText(c: Countdown, now: Date = new Date()): string {
  if (!c || !c.enabled || !c.date) return "";
  const days = daysUntil(c.date, now, !!c.yearly);
  if (days === null) return "";
  const label = (c.label || "").trim() || "倒数日";
  if (days === 0) return `${label} · 今天`;
  if (days > 0) return `${label} · 还有 ${days} 天`;
  return `${label} · 已过 ${-days} 天`;
}

/** 多条倒数日按剩余天数升序取前两条拼接；旧单条字段在列表为空时兜底 */
export function countdownsText(list: Countdown[], legacy?: Countdown, now: Date = new Date()): string {
  const src = (list || []).filter((c) => c && c.enabled && c.date);
  const all = src.length ? src : legacy && legacy.enabled && legacy.date ? [legacy] : [];
  return all
    .map((c) => ({ c, days: daysUntil(c.date, now, !!c.yearly) }))
    .filter((x) => x.days !== null)
    .sort((a, b) => (a.days as number) - (b.days as number))
    .slice(0, 2)
    .map((x) => countdownText(x.c, now))
    .join(" | ");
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

/** 最近 n 天（含今天）累计分钟数 */
export function sumMinutes(stats: Stats | null, from: Date, to: Date): number {
  let total = 0;
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  while (d <= end) {
    total += stats?.days?.[todayKey(d)]?.minutes || 0;
    d.setDate(d.getDate() + 1);
  }
  return total;
}

export function weekMinutes(stats: Stats | null, now: Date = new Date()): number {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  return sumMinutes(stats, start, now);
}

export function monthMinutes(stats: Stats | null, now: Date = new Date()): number {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return sumMinutes(stats, start, now);
}

/** 连续专注天数：今天没有记录时从昨天往回数 */
export function streakDays(stats: Stats | null, now: Date = new Date()): number {
  let count = 0;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!((stats?.days?.[todayKey(d)]?.minutes || 0) > 0)) d.setDate(d.getDate() - 1);
  while ((stats?.days?.[todayKey(d)]?.minutes || 0) > 0) {
    count++;
    d.setDate(d.getDate() - 1);
  }
  return count;
}

/** 12 周热力图：按周列（周一起），每列 7 天，最后一天是今天 */
export function heatmapWeeks(stats: Stats | null, weeks = 12, now: Date = new Date()): { date: string; minutes: number; future: boolean }[][] {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = (end.getDay() + 6) % 7; // 周一 = 0
  const start = new Date(end);
  start.setDate(end.getDate() - dow - (weeks - 1) * 7);
  const cols: { date: string; minutes: number; future: boolean }[][] = [];
  const cur = new Date(start);
  for (let w = 0; w < weeks; w++) {
    const col: { date: string; minutes: number; future: boolean }[] = [];
    for (let d = 0; d < 7; d++) {
      const key = todayKey(cur);
      col.push({ date: key, minutes: stats?.days?.[key]?.minutes || 0, future: cur > end });
      cur.setDate(cur.getDate() + 1);
    }
    cols.push(col);
  }
  return cols;
}

/** 导出 CSV（UTF-8，带 BOM 以便 Excel 打开） */
export function statsCsv(stats: Stats | null): string {
  const days = stats?.days || {};
  const lines = ["date,minutes,rounds"];
  for (const date of Object.keys(days).sort()) {
    lines.push(`${date},${days[date].minutes || 0},${days[date].rounds || 0}`);
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** 两个时区在同一时刻的时差（分钟，target - home） */
export function zoneOffsetDiff(homeTz: string, targetTz: string, at: Date): number {
  const fmt = (tz: string) => {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(at);
      const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
      const utc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
      return utc - at.getTime() + at.getMilliseconds();
    } catch {
      return NaN;
    }
  };
  const a = fmt(homeTz);
  const b = fmt(targetTz);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  return Math.round((b - a) / 60000);
}

export interface ConvertResult {
  ok: boolean;
  text: string;
}

/** 把 homeTz 的某个本地时间换算成 targetTz 的本地时间 */
export function convertZone(homeTz: string, targetTz: string, localInput: string): ConvertResult {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localInput);
  if (!m) return { ok: false, text: "请选择日期和时间" };
  const naive = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  const probe = new Date(naive);
  const homeOff = zoneOffsetDiff("UTC", homeTz, probe);
  const targetOff = zoneOffsetDiff("UTC", targetTz, probe);
  if (!Number.isFinite(homeOff) || !Number.isFinite(targetOff)) return { ok: false, text: "时区无效" };
  const target = new Date(naive - homeOff * 60000);
  try {
    const parts = new Intl.DateTimeFormat("zh-CN", {
      timeZone: targetTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(target);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    const hh = get("hour") === "24" ? "00" : get("hour");
    return { ok: true, text: `${get("year")}-${get("month")}-${get("day")} ${hh}:${get("minute")}` };
  } catch {
    return { ok: false, text: "时区无效" };
  }
}
