/** "HH:MM" 转当天分钟数，格式不对返回 null */
export function parseHhmm(raw: string): number | null {
  const t = (raw || "").trim();
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** 勿扰时段判断：起点小于终点为当天区间，起点大于终点为跨午夜区间；任一为空或相等视为未开启 */
export function isQuietAt(nowMinutes: number, start: string, end: string): boolean {
  const s = parseHhmm(start);
  const e = parseHhmm(end);
  if (s === null || e === null || s === e) return false;
  const now = ((nowMinutes % 1440) + 1440) % 1440;
  return s < e ? now >= s && now < e : now >= s || now < e;
}

export function isQuietNow(start: string, end: string, now: Date = new Date()): boolean {
  return isQuietAt(now.getHours() * 60 + now.getMinutes(), start, end);
}
