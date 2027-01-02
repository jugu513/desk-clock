#!/usr/bin/env node
// 浏览器 mock 交互测试：先 npm run build，再跑本脚本。
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4391;
const BASE = `http://127.0.0.1:${PORT}`;
const MOCK_KEY = "deskclock-mock-v1";
const SHOTS = join(ROOT, "docs", "screenshots");
mkdirSync(SHOTS, { recursive: true });

let failed = 0;
const pass = (m) => console.log(`  ok  ${m}`);
const fail = (m) => {
  failed++;
  console.error(`FAIL  ${m}`);
};
function check(cond, msg) {
  cond ? pass(msg) : fail(msg);
}

async function waitServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE + "/");
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("preview server not ready");
}

const server = spawn(join(ROOT, "node_modules/.bin/vite"), ["preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
  cwd: ROOT,
  stdio: "ignore",
});

function readMock(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}"), MOCK_KEY);
}

async function setRange(page, sel, value) {
  await page.locator(sel).evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  }, value);
}

let browser;
try {
  await waitServer();
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  const errors = [];
  const attach = (page, name) => {
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`${name} console: ${m.text()}`);
    });
  };

  // ---------- 1. 挂件：时钟 ----------
  const page = await ctx.newPage();
  attach(page, "widget");
  await page.goto(`${BASE}/?view=widget`);
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  check((await page.locator(".w-shell").getAttribute("data-mode")) === "clock", "默认时钟模式");
  const hm = (await page.locator(".w-clock .t-hm").textContent()) || "";
  check(/^\d{2}:\d{2}$/.test(hm), `时钟显示 HH:MM（${hm}）`);
  check(((await page.locator(".w-clock .t-sec").textContent()) || "").startsWith(":"), "默认显示秒");
  const dateText = (await page.locator(".w-date").textContent()) || "";
  check(/年\d+月\d+日/.test(dateText) && dateText.includes("星期"), `日期与星期（${dateText}）`);

  const barBefore = await page.locator(".w-bar").evaluate((el) => getComputedStyle(el).opacity);
  await page.hover(".w-shell");
  await page.waitForTimeout(280);
  const barAfter = await page.locator(".w-bar").evaluate((el) => getComputedStyle(el).opacity);
  check(barBefore === "0" && barAfter === "1", "悬停出现操作按钮");
  check((await page.locator(".w-bar [data-act]").count()) === 5, "悬停按钮含切换 / 设置 / 隐藏");
  const wBarLabels = await page.locator(".w-bar [data-act]").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") || ""));
  check(wBarLabels.length === 5 && wBarLabels.every((l) => l.trim().length > 0), "挂件图标按钮有 aria-label");
  check((await page.locator('.w-bar [data-act="mode"][data-mode="clock"]').getAttribute("aria-pressed")) === "true", "挂件模式按钮 aria-pressed 标记当前模式");

  // ---------- 2. 计时器 ----------
  await page.click('.w-bar [data-act="mode"][data-mode="timer"]');
  await page.waitForSelector(".w-timer:not(.hidden)");
  check((await page.locator('.w-bar [data-act="mode"][data-mode="timer"]').getAttribute("aria-pressed")) === "true", "切换模式后 aria-pressed 同步");
  check((await page.locator(".w-timer .t-remain").textContent()) === "05:00", "计时器默认 5 分钟");
  check(((await page.locator(".w-timer .w-status").textContent()) || "").includes("共 5 分钟"), "计时器初始状态");
  check((await page.locator('.w-timer [data-act="timer-toggle"] .lbl').textContent()) === "开始", "初始按钮为开始");

  await page.click('.w-presets [data-preset="1"]');
  await page.waitForTimeout(180);
  check((await page.locator(".w-timer .t-remain").textContent()) === "01:00", "预设 1 分钟生效");
  check((await readMock(page)).settings.timer_m === 1, "预设写入设置");

  await page.click('.w-timer [data-act="timer-toggle"]');
  await page.waitForTimeout(1150);
  check((await page.locator(".w-timer .w-status").textContent()) === "计时中", "开始后状态为计时中");
  check((await page.locator('.w-timer [data-act="timer-toggle"] .lbl').textContent()) === "暂停", "计时中按钮为暂停");
  const remRunning = (await page.locator(".w-timer .t-remain").textContent()) || "";
  check(remRunning === "00:59" || remRunning === "00:58", `倒计时在走（${remRunning}）`);

  await page.click('.w-timer [data-act="timer-toggle"]');
  await page.waitForTimeout(160);
  check((await page.locator(".w-timer .w-status").textContent()) === "已暂停", "暂停后状态为已暂停");
  check((await page.locator('.w-timer [data-act="timer-toggle"] .lbl').textContent()) === "继续", "暂停后按钮为继续");
  const remPaused = await page.locator(".w-timer .t-remain").textContent();
  await page.waitForTimeout(1100);
  check((await page.locator(".w-timer .t-remain").textContent()) === remPaused, "暂停后时间不走");

  await page.fill(".in-h", "0");
  await page.fill(".in-m", "0");
  await page.fill(".in-s", "2");
  await page.click('[data-act="timer-set"]');
  await page.waitForTimeout(180);
  check((await page.locator(".w-timer .t-remain").textContent()) === "00:02", "自定义 2 秒生效");
  check((await page.locator(".w-timer .w-status").textContent()) === "共 2 秒", "自定义时长状态");

  await page.click('.w-timer [data-act="timer-toggle"]');
  await page.waitForFunction(() => document.querySelector(".w-timer .w-status")?.textContent === "时间到", null, { timeout: 6000 });
  check((await page.locator(".w-shell").getAttribute("data-last-event")) === "timer_done", "计时结束触发事件");
  check((await page.locator(".w-timer .t-remain").textContent()) === "00:00", "计时结束显示 00:00");
  check((await page.locator('.w-timer [data-act="timer-toggle"] .lbl').textContent()) === "开始", "结束后按钮回到开始");
  await page.click('.w-timer [data-act="timer-reset"]');
  await page.waitForTimeout(180);
  check((await page.locator(".w-timer .t-remain").textContent()) === "00:02", "重置回到设定时长");

  // 输入 0 时拒绝
  await page.fill(".in-h", "0");
  await page.fill(".in-m", "0");
  await page.fill(".in-s", "0");
  await page.click('[data-act="timer-set"]');
  await page.waitForTimeout(150);
  check((await page.locator(".w-timer .t-remain").textContent()) === "00:02", "0 秒设定被拒绝");

  // 勿扰时段：当前时间落在区间内只弹通知不响铃
  const pad2 = (n) => String(n).padStart(2, "0");
  const hhmm = (mins) => `${pad2(Math.floor((mins % 1440) / 60))}:${pad2(mins % 60)}`;
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const quietStart = hhmm(nowMin + 1440 - 60);
  const quietEnd = hhmm(nowMin + 60);
  await page.evaluate(
    ({ key, s, e }) => {
      const raw = JSON.parse(localStorage.getItem(key) || "{}");
      raw.settings.quiet_start = s;
      raw.settings.quiet_end = e;
      localStorage.setItem(key, JSON.stringify(raw));
    },
    { key: MOCK_KEY, s: quietStart, e: quietEnd },
  );
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.click('.w-timer [data-act="timer-toggle"]');
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "timer_done", null, { timeout: 6000 });
  check((await page.locator(".w-shell").getAttribute("data-last-quiet")) === "1", "勿扰时段内只弹通知不响铃");

  // 清空勿扰时段后恢复正常响铃
  await page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    raw.settings.quiet_start = "";
    raw.settings.quiet_end = "";
    localStorage.setItem(key, JSON.stringify(raw));
  }, MOCK_KEY);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.fill(".in-h", "0");
  await page.fill(".in-m", "0");
  await page.fill(".in-s", "1");
  await page.click('[data-act="timer-set"]');
  await page.waitForTimeout(150);
  await page.click('.w-timer [data-act="timer-toggle"]');
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "timer_done", null, { timeout: 6000 });
  check((await page.locator(".w-shell").getAttribute("data-last-quiet")) === "0", "清空勿扰时段后正常响铃");

  // ---------- 3. 番茄钟（预览加速：1 分钟 = 1 秒） ----------
  await page.evaluate((key) => {
    localStorage.setItem("deskclock-mock-pomo-seconds", "1");
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    raw.settings.pomodoro_work_min = 2;
    raw.settings.pomodoro_break_min = 1;
    raw.settings.pomodoro_rounds = 2;
    raw.settings.mode = "pomodoro";
    localStorage.setItem(key, JSON.stringify(raw));
  }, MOCK_KEY);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.waitForSelector(".w-pomo:not(.hidden)");
  check((await page.locator(".w-pomo .t-remain").textContent()) === "00:02", "番茄钟工作时长");
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 1 / 2 轮 · 工作", "番茄钟显示轮次与阶段");
  check((await page.locator(".w-dots .dot").count()) === 2, "番茄钟轮次圆点");
  check((await page.locator(".w-pomo-stats").textContent()) === "今日 0 轮 · 0 分钟", "番茄视图初始统计为 0");

  // 给当前任务命名
  await page.fill(".w-task-input", "写周报");
  await page.press(".w-task-input", "Enter");
  await page.waitForTimeout(220);
  check((await readMock(page)).settings.pomo_task === "写周报", "番茄钟任务名写入设置");
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 1 / 2 轮 · 工作 · 写周报", "番茄视图显示任务名");

  await page.click('.w-pomo [data-act="pomo-toggle"]');
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "work_done", null, { timeout: 5000 });
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 1 / 2 轮 · 休息 · 写周报", "工作结束自动进入休息");
  check((await page.locator(".w-pomo .t-remain").textContent()) === "00:01", "休息时长 1 秒");
  check((await page.locator(".w-pomo-stats").textContent()) === "今日 1 轮 · 1 分钟", "完成工作阶段记一次统计");
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "break_done", null, { timeout: 4000 });
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 2 / 2 轮 · 工作 · 写周报", "休息结束自动进入下一轮");
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "work_done", null, { timeout: 5000 });
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 2 / 2 轮 · 休息 · 写周报", "第二轮工作结束进入休息");
  check((await page.locator(".w-pomo-stats").textContent()) === "今日 2 轮 · 2 分钟", "第二轮工作再记一次统计");
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "pomodoro_done", null, { timeout: 4000 });
  check((await page.locator(".w-pomo .w-status").textContent()) === "全部完成，休息一下 · 写周报", "全部轮次完成");
  check((await page.locator('.w-pomo [data-act="pomo-toggle"] .lbl').textContent()) === "开始", "完成后按钮回到开始");

  await page.click('.w-pomo [data-act="pomo-reset"]');
  await page.waitForTimeout(180);
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 1 / 2 轮 · 工作 · 写周报", "重置回到第一轮");
  await page.click('.w-pomo [data-act="pomo-toggle"]');
  await page.click('.w-pomo [data-act="pomo-toggle"]');
  await page.waitForTimeout(180);
  check((await page.locator('.w-pomo [data-act="pomo-toggle"] .lbl').textContent()) === "继续", "番茄钟可暂停");
  await page.click('.w-pomo [data-act="pomo-skip"]');
  await page.waitForTimeout(180);
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 1 / 2 轮 · 休息 · 写周报", "跳过工作进入休息");
  await page.click('.w-pomo [data-act="pomo-skip"]');
  await page.waitForTimeout(180);
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 2 / 2 轮 · 工作 · 写周报", "跳过休息进入下一轮");
  await page.click('.w-pomo [data-act="pomo-reset"]');

  // 恢复默认设置，准备设置页测试
  await page.evaluate((key) => {
    localStorage.removeItem("deskclock-mock-pomo-seconds");
    localStorage.setItem("deskclock-mock-no-popup", "1");
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    raw.settings.pomodoro_work_min = 25;
    raw.settings.pomodoro_break_min = 5;
    raw.settings.pomodoro_rounds = 4;
    raw.settings.timer_h = 0;
    raw.settings.timer_m = 5;
    raw.settings.timer_s = 0;
    raw.settings.mode = "clock";
    raw.settings.pomo_task = "";
    raw.settings.quiet_start = "22:00";
    raw.settings.quiet_end = "08:00";
    raw.settings.volume = 70;
    raw.settings.sound_file = "";
    raw.settings.world_clocks = [];
    raw.settings.countdown = { enabled: false, label: "", date: "" };
    raw.settings.countdowns = [];
    raw.settings.pomodoro_long_break_min = 15;
    raw.settings.pomodoro_long_interval = 4;
    raw.settings.pomodoro_auto_next = true;
    raw.settings.pomodoro_warn = true;
    raw.settings.timer_countup = false;
    localStorage.setItem(key, JSON.stringify(raw));
  }, MOCK_KEY);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");

  // 0.1.1 长休息与自动开关
  await page.evaluate((key) => {
    localStorage.setItem("deskclock-mock-pomo-seconds", "1");
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    raw.settings.pomodoro_work_min = 2;
    raw.settings.pomodoro_break_min = 1;
    raw.settings.pomodoro_long_break_min = 2;
    raw.settings.pomodoro_long_interval = 2;
    raw.settings.pomodoro_rounds = 3;
    raw.settings.pomodoro_auto_next = true;
    raw.settings.pomodoro_warn = false;
    raw.settings.mode = "pomodoro";
    localStorage.setItem(key, JSON.stringify(raw));
  }, MOCK_KEY);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.waitForSelector(".w-pomo:not(.hidden)");
  await page.click('.w-pomo [data-act="pomo-toggle"]');
  await page.waitForFunction(() => (document.querySelector(".w-pomo .w-status")?.textContent || "").includes("第 1 / 3 轮 · 休息"), null, { timeout: 5000 });
  check((await page.locator(".w-pomo .t-remain").textContent()) === "00:01", "第 1 轮后是短休息");
  await page.waitForFunction(() => (document.querySelector(".w-pomo .w-status")?.textContent || "").includes("长休息"), null, { timeout: 7000 });
  check((await page.locator(".w-pomo .w-status").textContent()).includes("第 2 / 3 轮 · 长休息"), "每 2 轮后进入长休息");
  check((await page.locator(".w-pomo .t-remain").textContent()) === "00:02", "长休息时长生效");
  await page.click('.w-pomo [data-act="pomo-reset"]');

  // 关掉自动进入下一阶段后需手动开始
  await page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    raw.settings.pomodoro_auto_next = false;
    raw.settings.pomodoro_long_interval = 0;
    raw.settings.pomodoro_rounds = 2;
    localStorage.setItem(key, JSON.stringify(raw));
  }, MOCK_KEY);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.waitForSelector(".w-pomo:not(.hidden)");
  await page.click('.w-pomo [data-act="pomo-toggle"]');
  await page.waitForFunction(() => (document.querySelector(".w-pomo .w-status")?.textContent || "").includes("休息"), null, { timeout: 5000 });
  await page.waitForTimeout(1600);
  check((await page.locator(".w-pomo .w-status").textContent()).includes("第 1 / 2 轮 · 休息"), "关掉自动进入后休息不会自动结束");
  check((await page.locator('.w-pomo [data-act="pomo-toggle"] .lbl').textContent()) === "开始", "关掉自动进入后需手动开始");

  // 正计时
  await page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    raw.settings.timer_countup = true;
    raw.settings.mode = "timer";
    localStorage.setItem(key, JSON.stringify(raw));
  }, MOCK_KEY);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.waitForSelector(".w-timer:not(.hidden)");
  check((await page.locator(".w-timer .w-status").textContent()) === "正计时", "正计时初始状态");
  check((await page.locator(".w-timer .t-remain").textContent()) === "00:00", "正计时从 00:00 开始");
  await page.click('.w-timer [data-act="timer-toggle"]');
  await page.waitForTimeout(1300);
  const counted = (await page.locator(".w-timer .t-remain").textContent()) || "";
  check(counted !== "00:00" && counted !== "05:00", `正计时向上累计（${counted}）`);
  check((await page.locator(".w-timer .w-status").textContent()) === "计时中", "正计时运行状态");
  await page.click('.w-timer [data-act="timer-toggle"]');
  check((await page.locator(".w-timer .w-status").textContent()) === "已暂停", "正计时可暂停");
  await page.click('.w-timer [data-act="timer-reset"]');
  check((await page.locator(".w-timer .t-remain").textContent()) === "00:00", "正计时重置归零");

  // 专注视图
  await page.keyboard.press("F11");
  await page.waitForTimeout(200);
  check(await page.locator(".w-focus").evaluate((el) => !el.classList.contains("hidden")), "F11 进入专注视图");
  check(((await page.locator(".w-focus-time").textContent()) || "").length >= 4, "专注视图显示大号时间");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  check(await page.locator(".w-focus").evaluate((el) => el.classList.contains("hidden")), "Esc 退出专注视图");

  // 恢复默认设置，继续设置页测试
  await page.evaluate((key) => {
    localStorage.removeItem("deskclock-mock-pomo-seconds");
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    raw.settings.timer_countup = false;
    raw.settings.daily_goal_min = 0;
    raw.settings.breath_guide = true;
    if (raw.stats?.days) { delete raw.stats.days["2027-01-05"]; delete raw.stats.days["2027-01-06"]; }
    raw.settings.mode = "clock";
    raw.settings.pomodoro_auto_next = true;
    raw.settings.pomodoro_long_interval = 4;
    raw.settings.pomodoro_long_break_min = 15;
    raw.settings.pomodoro_warn = true;
    raw.settings.pomodoro_work_min = 25;
    raw.settings.pomodoro_break_min = 5;
    raw.settings.pomodoro_rounds = 4;
    raw.settings.timer_h = 0;
    raw.settings.timer_m = 5;
    raw.settings.timer_s = 0;
    const d = new Date();
    const dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    raw.stats = { days: { [dk]: { rounds: 2, minutes: 2 } } };
    localStorage.setItem(key, JSON.stringify(raw));
  }, MOCK_KEY);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");

  // 挂件上的设置 / 隐藏按钮（mock 不弹窗）
  await page.click('.w-bar [data-act="settings"]');
  await page.click('.w-bar [data-act="hide"]');
  await page.waitForTimeout(120);
  check((await readMock(page)).visible === false, "隐藏挂件写入状态");
  await page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    raw.visible = true;
    localStorage.setItem(key, JSON.stringify(raw));
  }, MOCK_KEY);

  // ---------- 4. 设置窗口 ----------
  const settings = await ctx.newPage();
  attach(settings, "settings");
  await settings.goto(`${BASE}/?view=settings`);
  await settings.waitForSelector(".panel");
  check((await settings.locator(".nav-item").count()) === 6, "设置页六个页签");
  check(await settings.locator("#set-autostart").isChecked(), "开机自启默认开启");
  check((await settings.locator("#hk-toggle").inputValue()) === "Ctrl+Alt+T", "默认显示/隐藏热键");
  check((await settings.locator("#hk-pomodoro").inputValue()) === "Ctrl+Alt+P", "默认番茄钟热键");

  await settings.fill("#hk-toggle", "");
  await settings.click("#save-hotkeys");
  await settings.waitForTimeout(220);
  check(((await settings.locator("#app-toast").textContent()) || "").includes("热键不能为空"), "空热键保存提示热键不能为空");
  check((await readMock(settings)).settings.hotkey_toggle === "Ctrl+Alt+T", "空热键未写入设置");

  await settings.fill("#hk-toggle", "Ctrl+Alt+W");
  await settings.click("#save-hotkeys");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.hotkey_toggle === "Ctrl+Alt+W", "修改热键已保存");
  await settings.fill("#hk-toggle", "Ctrl+Alt+T");
  await settings.click("#save-hotkeys");
  await settings.waitForTimeout(280);

  await settings.click('.nav-item[data-tab="appearance"]');
  await settings.waitForSelector("#style-seg");
  check((await settings.locator(".swatch").count()) === 7, "七种配色可选");
  const swatchA11y = await settings.locator(".swatch").evaluateAll((els) =>
    els.map((el) => ({ label: el.getAttribute("aria-label") || "", pressed: el.getAttribute("aria-pressed") || "" })),
  );
  check(
    swatchA11y.length === 7 && swatchA11y.every((s) => s.label.trim().length > 0 && (s.pressed === "true" || s.pressed === "false")),
    "配色按钮有 aria-label 与 aria-pressed",
  );
  check(
    (await settings.locator('button[data-theme="system"]').getAttribute("aria-pressed")) === "true" &&
      (await settings.locator('button[data-theme="light"]').getAttribute("aria-pressed")) === "false",
    "主题分段按钮有 aria-pressed",
  );
  await settings.click('button[data-theme="dark"]');
  await settings.waitForTimeout(200);
  check((await settings.evaluate(() => document.documentElement.dataset.theme)) === "dark", "设置窗口切到深色");
  await settings.click('button[data-theme="light"]');
  await settings.waitForTimeout(200);
  await settings.click('button[data-theme="dark"]');
  await settings.click('button[data-theme="light"]');
  await settings.waitForTimeout(350);
  check((await readMock(settings)).settings.theme === "light", "连续切换主题按队列顺序保存");

  await settings.click('[data-style="plain"]');
  await settings.waitForTimeout(200);
  await settings.click('button.swatch[data-color="dark"]');
  await settings.waitForTimeout(200);
  await setRange(settings, "#set-font", 72);
  await setRange(settings, "#set-opacity", 0.8);
  await settings.click('[data-format="12"]');
  await settings.waitForTimeout(200);
  await settings.click("#set-seconds");
  await settings.waitForTimeout(200);
  await settings.click("#set-lunar");
  await settings.waitForTimeout(250);
  const changed = (await readMock(settings)).settings;
  check(changed.widget_style === "plain", "切换极简样式");
  check(changed.widget_color === "dark", "切换深色配色");
  check(changed.font_size === 72, "字号调整写入");
  check(Math.abs(changed.opacity - 0.8) < 0.02, "透明度调整写入");
  check(changed.time_format === "12", "切换 12 小时制");
  check(changed.show_seconds === false, "关闭秒显示");
  check(changed.show_lunar === true, "开启农历");

  // 世界时钟与倒数日
  await settings.click("#add-wc");
  await settings.waitForTimeout(260);
  check((await settings.locator(".wc-row").count()) === 1, "添加一个世界时钟");
  await settings.locator(".wc-label").fill("伦敦");
  await settings.locator(".wc-label").press("Tab");
  await settings.waitForTimeout(260);
  await settings.locator(".wc-tz").fill("Europe/London");
  await settings.locator(".wc-tz").press("Tab");
  await settings.waitForTimeout(260);
  const wcSaved = (await readMock(settings)).settings.world_clocks;
  check(wcSaved.length === 1 && wcSaved[0].label === "伦敦" && wcSaved[0].tz === "Europe/London", "世界时钟名称与时区保存");
  await settings.click("#add-cd");
  await settings.waitForTimeout(260);
  check((await settings.locator(".cd-row").count()) === 1, "添加一条倒数日");
  await settings.locator(".cd-label").fill("发版");
  await settings.locator(".cd-label").press("Tab");
  await settings.waitForTimeout(260);
  const future = new Date();
  future.setDate(future.getDate() + 10);
  const futureDate = `${future.getFullYear()}-${pad2(future.getMonth() + 1)}-${pad2(future.getDate())}`;
  await settings.locator(".cd-date").fill(futureDate);
  await settings.locator(".cd-date").press("Tab");
  await settings.waitForTimeout(260);
  await settings.locator(".cd-yearly").check();
  await settings.waitForTimeout(260);
  const cdSaved = (await readMock(settings)).settings.countdowns[0] || {};
  check(cdSaved.enabled === true && cdSaved.label === "发版" && cdSaved.date === futureDate, "倒数日设置保存");
  check(cdSaved.yearly === true, "倒数日每年重复保存");
  await settings.locator(".cd-yearly").uncheck();
  await settings.waitForTimeout(260);

  // 挂件重新加载后应用这些设置
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.waitForTimeout(250);
  check((await page.locator(".w-shell").getAttribute("data-style")) === "plain", "挂件应用极简样式");
  check((await page.locator(".w-shell").evaluate((el) => el.style.getPropertyValue("--w-bg"))) === "#14191f", "挂件应用深色配色");
  check((await page.locator(".w-shell").evaluate((el) => el.style.getPropertyValue("--w-font"))) === "72px", "挂件应用字号");
  check(await page.locator(".w-clock .t-sec").evaluate((el) => el.classList.contains("hidden")), "关闭秒后隐藏秒");
  check(!(await page.locator(".w-clock .t-suffix").evaluate((el) => el.classList.contains("hidden"))), "12 小时制显示上午/下午");
  check(((await page.locator(".w-date").textContent()) || "").includes("农历"), "挂件显示农历");
  const worldText = (await page.locator(".w-world").textContent()) || "";
  check(
    /伦敦 \d{2}:\d{2}/.test(worldText) && !(await page.locator(".w-world").evaluate((el) => el.classList.contains("hidden"))),
    `挂件显示世界时钟（${worldText}）`,
  );
  const cdText = (await page.locator(".w-countdown").textContent()) || "";
  check(cdText === "发版 · 还有 10 天", `挂件显示倒数日（${cdText}）`);

  // 恢复默认外观
  await settings.click('[data-style="card"]');
  await settings.waitForTimeout(150);
  await settings.click('button.swatch[data-color="paper"]');
  await settings.waitForTimeout(150);
  await settings.click('[data-format="24"]');
  await settings.waitForTimeout(150);
  await settings.click("#set-seconds");
  await settings.waitForTimeout(150);
  await settings.click("#set-lunar");
  await setRange(settings, "#set-font", 48);
  await setRange(settings, "#set-opacity", 0.95);
  await settings.waitForTimeout(300);
  const restored = (await readMock(settings)).settings;
  check(restored.widget_style === "card" && restored.widget_color === "paper" && restored.font_size === 48 && restored.time_format === "24", "恢复默认外观");

  // 计时设置
  await settings.click('.nav-item[data-tab="timer"]');
  await settings.waitForSelector("#set-work");
  await settings.locator("#set-work").fill("30");
  await settings.locator("#set-work").press("Tab");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.pomodoro_work_min === 30, "修改番茄钟工作时长");
  await settings.locator("#set-break").fill("10");
  await settings.locator("#set-break").press("Tab");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.pomodoro_break_min === 10, "修改番茄钟休息时长");
  await settings.locator("#set-rounds").fill("3");
  await settings.locator("#set-rounds").press("Tab");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.pomodoro_rounds === 3, "修改番茄钟轮数");
  await settings.locator("#set-long-break").fill("20");
  await settings.locator("#set-long-break").press("Tab");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.pomodoro_long_break_min === 20, "修改长休息时长");
  await settings.locator("#set-long-interval").fill("3");
  await settings.locator("#set-long-interval").press("Tab");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.pomodoro_long_interval === 3, "修改长休息间隔");
  await settings.click("#set-pomo-auto");
  await settings.waitForTimeout(250);
  check((await readMock(settings)).settings.pomodoro_auto_next === false, "关闭自动进入下一阶段");
  await settings.click("#set-pomo-auto");
  await settings.waitForTimeout(200);
  await settings.click("#set-pomo-warn");
  await settings.waitForTimeout(250);
  check((await readMock(settings)).settings.pomodoro_warn === false, "关闭结束前 1 分钟提醒");
  await settings.click("#set-pomo-warn");
  await settings.waitForTimeout(200);
  await settings.click("#set-countup");
  await settings.waitForTimeout(250);
  check((await readMock(settings)).settings.timer_countup === true, "开启正计时");
  await settings.click("#set-countup");
  await settings.waitForTimeout(200);
  await settings.locator("#set-long-break").fill("15");
  await settings.locator("#set-long-break").press("Tab");
  await settings.waitForTimeout(260);
  await settings.locator("#set-long-interval").fill("4");
  await settings.locator("#set-long-interval").press("Tab");
  await settings.waitForTimeout(260);
  await settings.locator("#set-goal").fill("90");
  await settings.locator("#set-goal").press("Tab");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.daily_goal_min === 90, "设置每日目标");
  check((await settings.locator("#stat-goal").textContent() || "").includes("/ 90 分钟"), "统计面板显示目标进度");
  await settings.click("#set-breath");
  await settings.waitForTimeout(250);
  check((await readMock(settings)).settings.breath_guide === false, "关闭休息呼吸引导");
  await settings.click("#set-breath");
  await settings.waitForTimeout(200);
  await settings.locator("#manual-min").fill("25");
  await settings.locator("#manual-date").fill("2027-01-06");
  await settings.click("#add-manual");
  await settings.waitForTimeout(300);
  check((await readMock(settings)).stats.days["2027-01-06"]?.minutes === 25, "手动补录计入统计");
  await settings.locator("#manual-min").fill("10");
  await settings.locator("#manual-date").fill("2027-01-05");
  await settings.click("#add-manual");
  await settings.waitForTimeout(300);
  check((await readMock(settings)).stats.days["2027-01-05"]?.minutes === 10, "补录指定日期");
  await settings.locator("#set-goal").fill("0");
  await settings.locator("#set-goal").press("Tab");
  await settings.waitForTimeout(260);
  await settings.click("#set-sound");
  await settings.waitForTimeout(250);
  check((await readMock(settings)).settings.sound === false, "关闭提示音");
  await settings.click("#set-sound");
  await settings.waitForTimeout(200);

  // 音量、自定义提示音、勿扰时段
  await setRange(settings, "#set-volume", 40);
  await settings.waitForTimeout(260);
  check((await readMock(settings)).settings.volume === 40, "音量调整写入");
  await settings.locator("#set-sound-file").fill("D:\\sounds\\bell.mp3");
  await settings.locator("#set-sound-file").press("Tab");
  await settings.waitForTimeout(260);
  check((await readMock(settings)).settings.sound_file === "D:\\sounds\\bell.mp3", "自定义提示音路径写入");
  await settings.click("#clear-sound");
  await settings.waitForTimeout(260);
  check((await readMock(settings)).settings.sound_file === "", "清除自定义提示音");
  await settings.locator("#set-quiet-start").fill("23:00");
  await settings.locator("#set-quiet-start").press("Tab");
  await settings.waitForTimeout(260);
  await settings.locator("#set-quiet-end").fill("07:00");
  await settings.locator("#set-quiet-end").press("Tab");
  await settings.waitForTimeout(260);
  const quietSaved = (await readMock(settings)).settings;
  check(quietSaved.quiet_start === "23:00" && quietSaved.quiet_end === "07:00", "勿扰时段写入");

  // 番茄统计与当前任务
  check(((await settings.locator("#stat-today-rounds").textContent()) || "").includes("2 轮"), "统计显示今日完成轮数");
  check(((await settings.locator("#stat-today-minutes").textContent()) || "").includes("2 分钟"), "统计显示今日专注分钟");
  check((await settings.locator(".bars .bar-col").count()) === 7, "统计显示最近 7 天柱状图");
  await settings.locator("#set-pomo-task").fill("背单词");
  await settings.locator("#set-pomo-task").press("Tab");
  await settings.waitForTimeout(260);
  check((await readMock(settings)).settings.pomo_task === "背单词", "设置页保存当前任务");
  // 专注模板：新增 → 改内容 → 套用 → 删除
  await settings.click("#add-tpl");
  await settings.waitForSelector(".tpl-row");
  await settings.locator(".tpl-row [data-tpl-items]").first().fill("写周报 3, 复盘 1");
  await settings.locator(".tpl-row [data-tpl-items]").first().press("Tab");
  await settings.waitForTimeout(300);
  await settings.locator(".tpl-row [data-tpl-name]").first().fill("周报日");
  await settings.locator(".tpl-row [data-tpl-name]").first().press("Tab");
  await settings.waitForTimeout(300);
  const tplSaved = (await readMock(settings)).settings.pomo_templates;
  check(
    tplSaved.length === 1 && tplSaved[0].name === "周报日" && tplSaved[0].items.length === 2 && tplSaved[0].items[0].est === 3,
    "模板保存任务与番茄数",
  );
  await settings.click("[data-tpl-apply]");
  await settings.waitForTimeout(260);
  const applied = (await readMock(settings)).settings;
  check(
    (applied.pomo_tasks || []).some((t) => t.title === "写周报" && t.est === 3) && applied.pomo_task === "写周报",
    "套用模板写入今日任务并设为当前任务",
  );
  await settings.click("[data-tpl-del]");
  await settings.waitForTimeout(260);
  check(((await readMock(settings)).settings.pomo_templates || []).length === 0, "删除模板");
  await settings.click("#clear-stats");
  await settings.waitForSelector(".modal-box");
  const dialogLabel = await settings.locator('.modal-box[role="dialog"]').evaluate((el) => {
    const id = el.getAttribute("aria-labelledby") || "";
    const title = id ? document.getElementById(id) : null;
    return { id, title: title ? title.textContent || "" : "" };
  });
  check(dialogLabel.id.length > 0 && dialogLabel.title.includes("清空统计"), "确认框 aria-labelledby 指向标题");
  check((await settings.evaluate(() => document.activeElement?.getAttribute("data-v") || "")) === "1", "确认框默认聚焦主按钮");
  const focusTrail = [];
  for (let i = 0; i < 6; i++) {
    await settings.keyboard.press("Tab");
    focusTrail.push(
      await settings.evaluate(() => {
        const el = document.activeElement;
        const box = document.querySelector(".modal-box");
        return { inside: !!el && !!box && box.contains(el), v: el ? el.getAttribute("data-v") : null };
      }),
    );
  }
  check(focusTrail.every((f) => f.inside), "Tab 焦点困在弹窗内");
  check(focusTrail.some((f) => f.v === "0") && focusTrail.some((f) => f.v === "1"), "Tab 在弹窗按钮间循环");
  await settings.keyboard.press("Shift+Tab");
  check(
    await settings.evaluate(() => {
      const el = document.activeElement;
      const box = document.querySelector(".modal-box");
      return !!el && !!box && box.contains(el);
    }),
    "Shift+Tab 焦点仍在弹窗内",
  );
  await settings.keyboard.press("Escape");
  await settings.waitForTimeout(160);
  check((await settings.locator(".modal-box").count()) === 0, "确认框按 Esc 关闭");
  check((await settings.evaluate(() => document.activeElement?.id || "")) === "clear-stats", "Esc 关闭后焦点还原");
  check(((await settings.locator("#stat-today-rounds").textContent()) || "").includes("2 轮"), "Esc 关闭后未清空统计");
  await settings.click("#clear-stats");
  await settings.waitForSelector(".modal-box");
  await settings.click('.modal-box [data-v="1"]');
  await settings.waitForTimeout(320);
  check(Object.keys((await readMock(settings)).stats.days).length === 0, "清空番茄统计");
  check(((await settings.locator("#stat-today-rounds").textContent()) || "").includes("0 轮"), "清空后今日轮数归零");

  // 恢复
  await settings.locator("#set-work").fill("25");
  await settings.locator("#set-work").press("Tab");
  await settings.waitForTimeout(220);
  await settings.locator("#set-break").fill("5");
  await settings.locator("#set-break").press("Tab");
  await settings.waitForTimeout(220);
  await settings.locator("#set-rounds").fill("4");
  await settings.locator("#set-rounds").press("Tab");
  await settings.waitForTimeout(220);
  await settings.locator("#set-pomo-task").fill("");
  await settings.locator("#set-pomo-task").press("Tab");
  await settings.waitForTimeout(220);
  await setRange(settings, "#set-volume", 70);
  await settings.waitForTimeout(220);
  await settings.locator("#set-quiet-start").fill("22:00");
  await settings.locator("#set-quiet-start").press("Tab");
  await settings.waitForTimeout(220);
  await settings.locator("#set-quiet-end").fill("08:00");
  await settings.locator("#set-quiet-end").press("Tab");
  await settings.waitForTimeout(220);

  // 智能增强
  await settings.click('.nav-item[data-tab="ai"]');
  await settings.waitForSelector("#save-ai");
  const aiPanelText = (await settings.locator("#content").textContent()) || "";
  check(aiPanelText.includes("快捷指令") && !aiPanelText.includes("智能指令"), "设置页使用快捷指令");
  check((await settings.locator("#save-ai").textContent()) === "保存设置", "AI 保存按钮文案");
  check(((await settings.locator("#ai-history").textContent()) || "").includes("还没有操作记录。"), "空操作记录提示");
  await settings.click('[data-ai-mode="precise"]');
  await settings.click("#save-ai");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.ai.mode === "precise", "智能增强切到精准模式并保存");
  check(((await settings.locator("#app-toast").textContent()) || "").includes("设置已保存"), "AI 设置保存提示");
  await settings.click('[data-ai-mode="standard"]');
  await settings.click("#save-ai");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.ai.mode === "standard", "智能增强切回标准模式");

  // 保存校验：明文 http 被拒绝，https / 本机 http 可用
  const aiBefore = (await readMock(settings)).settings.ai;
  await settings.fill("#ai-base", "http://example.com/v1");
  await settings.click("#save-ai");
  await settings.waitForTimeout(220);
  check(
    ((await settings.locator("#app-toast").textContent()) || "").includes("接口地址需使用 https://"),
    "AI 接口拒绝明文 http 地址",
  );
  check((await readMock(settings)).settings.ai.base_url === aiBefore.base_url, "拒绝明文 http 后设置未写入");

  // mock 与 Rust 对齐：自定义接口缺密钥 / 模型报错
  await settings.fill("#ai-base", "https://example.com/v1");
  await settings.fill("#ai-model", "my-model");
  await settings.fill("#ai-key", "");
  await settings.click("#save-ai");
  await settings.waitForTimeout(220);
  check(
    ((await settings.locator("#app-toast").textContent()) || "").includes("自定义接口地址时必须填写自己的 API 密钥"),
    "mock 自定义接口缺密钥报错与 Rust 一致",
  );
  check((await readMock(settings)).settings.ai.base_url === aiBefore.base_url, "缺密钥时自定义接口未保存");
  await settings.fill("#ai-model", "");
  await settings.fill("#ai-key", "sk-test");
  await settings.click("#save-ai");
  await settings.waitForTimeout(220);
  check(
    ((await settings.locator("#app-toast").textContent()) || "").includes("自定义接口地址时请填写模型名"),
    "mock 自定义接口缺模型报错与 Rust 一致",
  );
  check((await readMock(settings)).settings.ai.base_url === aiBefore.base_url, "缺模型时自定义接口未保存");

  await settings.fill("#ai-base", "https://example.com/v1");
  await settings.fill("#ai-model", "x".repeat(61));
  await settings.click("#save-ai");
  await settings.waitForTimeout(220);
  check(((await settings.locator("#app-toast").textContent()) || "").includes("模型名最多 60 个字符"), "AI 模型名长度校验");
  await settings.fill("#ai-model", "my-model");
  await settings.fill("#ai-key", "k".repeat(201));
  await settings.click("#save-ai");
  await settings.waitForTimeout(220);
  check(((await settings.locator("#app-toast").textContent()) || "").includes("密钥太长"), "AI 密钥长度校验");
  await settings.fill("#ai-key", "sk-test");
  await settings.click("#save-ai");
  await settings.waitForTimeout(280);
  let aiSet = (await readMock(settings)).settings.ai;
  check(
    aiSet.base_url === "https://example.com/v1" &&
      aiSet.model === "my-model" &&
      aiSet.api_key === "sk-test" &&
      aiSet.mode === "standard",
    "AI 自定义 https 接口保存",
  );

  await settings.fill("#ai-base", "http://localhost:11434/v1");
  await settings.click("#save-ai");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.ai.base_url === "http://localhost:11434/v1", "AI 本机 localhost 接口允许保存");
  await settings.fill("#ai-base", "http://127.0.0.1:8080/v1");
  await settings.click("#save-ai");
  await settings.waitForTimeout(280);
  check((await readMock(settings)).settings.ai.base_url === "http://127.0.0.1:8080/v1", "AI 本机 127.0.0.1 接口允许保存");

  await settings.fill("#ai-base", "");
  await settings.fill("#ai-model", "");
  await settings.fill("#ai-key", "");
  await settings.click("#save-ai");
  await settings.waitForTimeout(280);
  aiSet = (await readMock(settings)).settings.ai;
  check(aiSet.base_url === "" && aiSet.model === "" && aiSet.api_key === "", "AI 恢复内置免费接口");

  // 未开启提示
  await settings.locator("#ai-enabled").uncheck();
  await settings.click("#save-ai");
  await settings.waitForTimeout(260);
  await settings.fill(".ai-input", "设置一个 25 分钟计时器");
  await settings.click("#ai-plan-btn");
  await settings.waitForTimeout(220);
  check(
    ((await settings.locator("#app-toast").textContent()) || "").includes("智能增强未开启，请先到设置里开启"),
    "未开启时提示先到设置里开启",
  );
  await settings.locator("#ai-enabled").check();
  await settings.click("#save-ai");
  await settings.waitForTimeout(260);

  await settings.click('[data-ai-sample="设置一个 25 分钟计时器"]');
  check((await settings.locator(".ai-input").inputValue()) === "设置一个 25 分钟计时器", "示例按钮填入输入框");
  await settings.fill(".ai-input", "设置一个 25 分钟计时器");
  await settings.click("#ai-plan-btn");
  await settings.waitForSelector("#ai-plan-box:not(.hidden)");
  await settings.waitForTimeout(220);
  const aiPlanText = (await settings.locator(".ai-plan").textContent()) || "";
  check(aiPlanText.includes("timer"), `智能增强生成 DSL 计划（${aiPlanText}）`);
  check(((await settings.locator(".ai-review").textContent()) || "").includes("检查通过"), "智能增强检查通过显示");
  const aiMeta = (await settings.locator("#ai-meta").textContent()) || "";
  check(aiMeta.includes("类别：计时器 · 3 轮"), `类别与轮数显示（${aiMeta}）`);

  // 确认前校验：输入被改动（即使没触发 input 事件）也不能执行旧计划
  const histBeforeGuard = ((await readMock(settings)).aiHistory || []).length;
  await settings.locator(".ai-input").evaluate((el) => {
    el.value = "设置一个 10 分钟计时器";
  });
  await settings.click(".ai-confirm");
  await settings.waitForTimeout(220);
  check(
    ((await settings.locator("#app-toast").textContent()) || "").includes("指令已修改，请重新生成计划"),
    "确认前校验当前指令与计划快照不一致",
  );
  check(await settings.locator(".ai-confirm").isDisabled(), "校验失败后确认按钮不可用");
  check((((await readMock(settings)).aiHistory || []).length) === histBeforeGuard, "校验失败未执行旧计划");

  // 输入事件修改指令：旧计划立即作废
  await settings.click("#ai-plan-btn");
  await settings.waitForSelector("#ai-plan-box:not(.hidden)");
  await settings.waitForTimeout(220);
  check(!(await settings.locator(".ai-confirm").isDisabled()), "重新生成计划后确认按钮可用");
  await settings.fill(".ai-input", "设置一个 20 分钟计时器");
  await settings.waitForTimeout(140);
  check(((await settings.locator("#ai-result").textContent()) || "").includes("指令已修改，请重新生成计划"), "输入事件修改指令后提示重新生成计划");
  check((((await settings.locator(".ai-plan").textContent()) || "").trim()) === "", "输入事件修改指令后旧计划已清空");
  check(await settings.locator(".ai-confirm").isDisabled(), "输入事件修改指令后确认按钮不可用");

  // 重新生成正确指令后执行
  await settings.fill(".ai-input", "设置一个 25 分钟计时器");
  await settings.click("#ai-plan-btn");
  await settings.waitForSelector("#ai-plan-box:not(.hidden)");
  await settings.waitForTimeout(220);
  await settings.click(".ai-confirm");
  await settings.waitForTimeout(360);
  const aiSaved = (await readMock(settings)).settings;
  check(aiSaved.timer_h === 0 && aiSaved.timer_m === 25 && aiSaved.timer_s === 0, "智能增强确认执行写入计时器默认时长");
  check(((await settings.locator(".ai-result").textContent()) || "").includes("计时器已设为 25 分钟"), "智能增强执行结果提示");
  check((((await settings.locator(".ai-plan").textContent()) || "").trim()) === "", "执行成功后计划区已清空");
  check(await settings.locator(".ai-confirm").isDisabled(), "执行成功后确认按钮不可用");
  const histMock = (await readMock(settings)).aiHistory || [];
  check(
    histMock.length === 1 && histMock[0].undone === false && histMock[0].choice === "timer" && histMock[0].undoable === true,
    "AI 执行写入操作记录",
  );
  check(((await settings.locator("#ai-history").textContent()) || "").includes("设置一个 25 分钟计时器"), "设置页显示操作记录");
  check((await settings.locator("[data-ai-undo]").count()) === 1, "可撤回记录显示撤回按钮");
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.waitForTimeout(200);
  check(((await page.locator(".w-timer .t-remain").textContent()) || "") === "25:00", "AI 执行后挂件计时器变为 25:00");
  await settings.click("[data-ai-undo]");
  await settings.waitForTimeout(400);
  const afterUndo = await readMock(settings);
  check(
    afterUndo.settings.timer_h === 0 && afterUndo.settings.timer_m === 5 && afterUndo.settings.timer_s === 0,
    "撤回后计时器默认时长恢复",
  );
  check(((afterUndo.aiHistory || [])[0] || {}).undone === true, "撤回后操作记录标记为已撤回");
  check(((await settings.locator("#ai-history").textContent()) || "").includes("已撤回"), "操作记录显示已撤回状态");
  check((await settings.locator("[data-ai-undo]").count()) === 0, "已撤回记录不再显示撤回按钮");
  const undoneId = ((afterUndo.aiHistory || [])[0] || {}).id;
  await settings.evaluate((id) => {
    const box = document.getElementById("ai-history");
    if (!box) return;
    const btn = document.createElement("button");
    btn.id = "dup-undo";
    btn.setAttribute("data-ai-undo", id || "");
    box.appendChild(btn);
  }, undoneId);
  await settings.click("#dup-undo");
  await settings.waitForTimeout(260);
  check(
    ((await settings.locator("#app-toast").textContent()) || "").includes("已经撤回过了"),
    "重复撤回提示这条记录已经撤回过了",
  );
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.waitForTimeout(200);
  check(((await page.locator(".w-timer .t-remain").textContent()) || "") === "05:00", "撤回后挂件计时器恢复 05:00");

  // 不可撤回记录有说明时界面显示
  await settings.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    raw.aiHistory = [
      {
        id: "h-locked",
        at: "2027-01-01 10:00:00",
        instruction: "历史记录",
        mode: "standard",
        plan: "timer 1m",
        review: "",
        authorized: true,
        rounds: 1,
        choice: "timer",
        messages: ["已执行"],
        undoable: false,
        undone: false,
        undo_note: "这条记录已过期，无法撤回",
        undo_data: "",
      },
      ...(raw.aiHistory || []),
    ];
    localStorage.setItem(key, JSON.stringify(raw));
  }, MOCK_KEY);
  await settings.reload();
  await settings.waitForSelector(".panel");
  await settings.click('.nav-item[data-tab="ai"]');
  await settings.waitForSelector("#ai-history");
  const lockedHistoryText = (await settings.locator("#ai-history").textContent()) || "";
  check(
    lockedHistoryText.includes("不可撤回") && lockedHistoryText.includes("这条记录已过期，无法撤回"),
    "不可撤回记录显示说明",
  );

  // 数据
  await settings.click('.nav-item[data-tab="data"]');
  await settings.waitForSelector(".usage-grid");
  check(((await settings.locator(".path-list code").first().textContent()) || "").includes("桌面时钟"), "数据页显示路径");
  await settings.click("#uninstall-btn");
  await settings.waitForSelector(".modal-box");
  const uninstallLabel = await settings.locator('.modal-box[role="dialog"]').evaluate((el) => {
    const id = el.getAttribute("aria-labelledby") || "";
    const title = id ? document.getElementById(id) : null;
    return { id, title: title ? title.textContent || "" : "" };
  });
  check(uninstallLabel.id.length > 0 && uninstallLabel.title.includes("卸载"), "卸载对话框 aria-labelledby 指向标题");
  const uninstallTrail = [];
  for (let i = 0; i < 5; i++) {
    await settings.keyboard.press("Tab");
    uninstallTrail.push(
      await settings.evaluate(() => {
        const el = document.activeElement;
        const box = document.querySelector(".modal-box");
        return !!el && !!box && box.contains(el);
      }),
    );
  }
  check(uninstallTrail.every(Boolean), "卸载对话框 Tab 焦点不逃逸");
  await settings.keyboard.press("Escape");
  await settings.waitForTimeout(160);
  check((await settings.locator(".modal-box").count()) === 0, "卸载对话框按 Esc 关闭");
  await settings.click("#backup-now");
  await settings.waitForTimeout(320);
  check(!!(await readMock(settings)).settings.last_backup, "立即备份记录时间");
  await settings.click("#clear-backups");
  await settings.waitForSelector(".modal-box");
  await settings.click('.modal-box [data-v="1"]');
  await settings.waitForTimeout(320);
  check((await readMock(settings)).settings.last_backup === null, "清理旧备份");

  // 关于
  await settings.click('.nav-item[data-tab="about"]');
  await settings.waitForSelector(".qr-row img");
  await settings
    .waitForFunction(
      () => Array.from(document.querySelectorAll(".qr-row img")).every((i) => i.complete && i.naturalWidth > 0),
      { timeout: 5000 },
    )
    .catch(() => {});
  const imgOk = await settings.evaluate(() => Array.from(document.querySelectorAll(".qr-row img")).every((i) => i.complete && i.naturalWidth > 0));
  check(imgOk, "关于页收款码加载");
  await settings.click(".qr-row img");
  await settings.waitForSelector(".zoom-mask");
  await settings.keyboard.press("Escape");
  await settings.waitForTimeout(120);
  check((await settings.locator(".zoom-mask").count()) === 0, "收款码放大遮罩按 Esc 关闭");
  check((await settings.locator(".log-item").count()) >= 1, "关于页更新日志");
  check((await settings.locator(".log-item").first().textContent()).includes("0.1.1"), "更新日志含版本号");
  check((await settings.locator("[data-url]").allTextContents()).some((t) => t.includes("便签贴")), "关于页其他作品含便签贴");

  // 设置页（外观）截图
  await settings.click('.nav-item[data-tab="appearance"]');
  await settings.waitForSelector("#style-seg");
  await settings.setViewportSize({ width: 900, height: 720 });
  await settings.evaluate(() => document.getElementById("app-toast")?.classList.remove("show"));
  await settings.waitForTimeout(300);
  await settings.screenshot({ path: join(SHOTS, "settings.png") });

  check(errors.length === 0, `页面无报错${errors.length ? "：" + errors.slice(0, 5).join(" | ") : ""}`);

  // ---------- 5. 挂件截图（全新上下文，默认设置） ----------
  const shotCtx = await browser.newContext({ viewport: { width: 320, height: 152 }, deviceScaleFactor: 2 });
  const shot = await shotCtx.newPage();
  await shot.goto(`${BASE}/?view=widget`);
  await shot.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await shot.waitForTimeout(350);
  await shot.screenshot({ path: join(SHOTS, "clock.png"), omitBackground: true });

  await shot.setViewportSize({ width: 340, height: 250 });
  await shot.click('.w-bar [data-act="mode"][data-mode="timer"]');
  await shot.waitForSelector(".w-timer:not(.hidden)");
  await shot.click('.w-presets [data-preset="25"]');
  await shot.waitForTimeout(250);
  await shot.hover(".w-shell");
  await shot.waitForTimeout(250);
  await shot.screenshot({ path: join(SHOTS, "timer.png"), omitBackground: true });

  await shot.setViewportSize({ width: 340, height: 260 });
  await shot.click('.w-bar [data-act="mode"][data-mode="pomodoro"]');
  await shot.waitForSelector(".w-pomo:not(.hidden)");
  await shot.waitForTimeout(250);
  await shot.hover(".w-shell");
  await shot.waitForTimeout(250);
  await shot.screenshot({ path: join(SHOTS, "pomodoro.png"), omitBackground: true });
  await shotCtx.close();
} catch (e) {
  fail(String(e && e.stack ? e.stack : e));
} finally {
  if (browser) await browser.close();
  server.kill();
}

console.log(failed ? `\n${failed} 项未通过` : "\n全部通过");
process.exit(failed ? 1 : 0);
