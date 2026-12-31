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

  // ---------- 2. 计时器 ----------
  await page.click('.w-bar [data-act="mode"][data-mode="timer"]');
  await page.waitForSelector(".w-timer:not(.hidden)");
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

  await page.click('.w-pomo [data-act="pomo-toggle"]');
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "work_done", null, { timeout: 5000 });
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 1 / 2 轮 · 休息", "工作结束自动进入休息");
  check((await page.locator(".w-pomo .t-remain").textContent()) === "00:01", "休息时长 1 秒");
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "break_done", null, { timeout: 4000 });
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 2 / 2 轮 · 工作", "休息结束自动进入下一轮");
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "work_done", null, { timeout: 5000 });
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 2 / 2 轮 · 休息", "第二轮工作结束进入休息");
  await page.waitForFunction(() => document.querySelector(".w-shell")?.getAttribute("data-last-event") === "pomodoro_done", null, { timeout: 4000 });
  check((await page.locator(".w-pomo .w-status").textContent()) === "全部完成，休息一下", "全部轮次完成");
  check((await page.locator('.w-pomo [data-act="pomo-toggle"] .lbl').textContent()) === "开始", "完成后按钮回到开始");

  await page.click('.w-pomo [data-act="pomo-reset"]');
  await page.waitForTimeout(180);
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 1 / 2 轮 · 工作", "重置回到第一轮");
  await page.click('.w-pomo [data-act="pomo-toggle"]');
  await page.click('.w-pomo [data-act="pomo-toggle"]');
  await page.waitForTimeout(180);
  check((await page.locator('.w-pomo [data-act="pomo-toggle"] .lbl').textContent()) === "继续", "番茄钟可暂停");
  await page.click('.w-pomo [data-act="pomo-skip"]');
  await page.waitForTimeout(180);
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 1 / 2 轮 · 休息", "跳过工作进入休息");
  await page.click('.w-pomo [data-act="pomo-skip"]');
  await page.waitForTimeout(180);
  check((await page.locator(".w-pomo .w-status").textContent()) === "第 2 / 2 轮 · 工作", "跳过休息进入下一轮");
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
  check((await settings.locator(".nav-item").count()) === 5, "设置页五个页签");
  check(await settings.locator("#set-autostart").isChecked(), "开机自启默认开启");
  check((await settings.locator("#hk-toggle").inputValue()) === "Ctrl+Alt+T", "默认显示/隐藏热键");
  check((await settings.locator("#hk-pomodoro").inputValue()) === "Ctrl+Alt+P", "默认番茄钟热键");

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
  await settings.click('[data-theme="dark"]');
  await settings.waitForTimeout(200);
  check((await settings.evaluate(() => document.documentElement.dataset.theme)) === "dark", "设置窗口切到深色");
  await settings.click('[data-theme="light"]');
  await settings.waitForTimeout(200);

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

  // 挂件重新加载后应用这些设置
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.ready === "1");
  await page.waitForTimeout(250);
  check((await page.locator(".w-shell").getAttribute("data-style")) === "plain", "挂件应用极简样式");
  check((await page.locator(".w-shell").evaluate((el) => el.style.getPropertyValue("--w-bg"))) === "#1f1d1b", "挂件应用深色配色");
  check((await page.locator(".w-shell").evaluate((el) => el.style.getPropertyValue("--w-font"))) === "72px", "挂件应用字号");
  check(await page.locator(".w-clock .t-sec").evaluate((el) => el.classList.contains("hidden")), "关闭秒后隐藏秒");
  check(!(await page.locator(".w-clock .t-suffix").evaluate((el) => el.classList.contains("hidden"))), "12 小时制显示上午/下午");
  check(((await page.locator(".w-date").textContent()) || "").includes("农历"), "挂件显示农历");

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
  await settings.click("#set-sound");
  await settings.waitForTimeout(250);
  check((await readMock(settings)).settings.sound === false, "关闭提示音");
  await settings.click("#set-sound");
  await settings.waitForTimeout(200);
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

  // 数据
  await settings.click('.nav-item[data-tab="data"]');
  await settings.waitForSelector(".usage-grid");
  check(((await settings.locator(".path-list code").first().textContent()) || "").includes("桌面时钟"), "数据页显示路径");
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
  const imgOk = await settings.evaluate(() => Array.from(document.querySelectorAll(".qr-row img")).every((i) => i.complete && i.naturalWidth > 0));
  check(imgOk, "关于页收款码加载");
  check((await settings.locator(".log-item").count()) >= 1, "关于页更新日志");
  check((await settings.locator(".log-item").first().textContent()).includes("0.1.0"), "更新日志含版本号");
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

  await shot.setViewportSize({ width: 340, height: 214 });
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
