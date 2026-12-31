import { Solar } from "lunar-typescript";

const cache = new Map<string, string>();

/** 农历日期，例如「农历冬月廿三」；失败时返回空串，不影响时钟显示。 */
export function lunarLabel(date: Date): string {
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let label = "";
  try {
    const lunar = Solar.fromDate(date).getLunar();
    label = `农历${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`;
  } catch {
    label = "";
  }
  cache.set(key, label);
  return label;
}

/** 干支生肖，例如「丙午年 属马」，用于提示文字。 */
export function lunarYearLabel(date: Date): string {
  try {
    const lunar = Solar.fromDate(date).getLunar();
    return `${lunar.getYearInGanZhi()}年 属${lunar.getYearShengXiao()}`;
  } catch {
    return "";
  }
}
