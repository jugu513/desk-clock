import { api, onEvent } from "./api";
import { APP_NAME, APP_VERSION, CHANGELOG, OTHER_WORKS, RELEASES_API, RELEASES_PAGE } from "./config";
import { recentDays, todayKey } from "./extra";
import { previewSound } from "./sound";
import { applyAppTheme, WIDGET_COLORS } from "./theme";
import type { AiHistoryEntry, AiPlan, DataUsage, Settings, Stats, WorldClock } from "./types";
import { $, escapeHtml, formatBytes, formatDateTime, iconSvg, modalConfirm, setupDialog, toast } from "./ui";
import { windowReady } from "./win";

type STab = "general" | "appearance" | "timer" | "ai" | "data" | "about";

const AI_CHOICE_LABELS: Record<string, string> = {
  timer: "计时器",
  pomodoro: "番茄钟",
  world: "世界时钟",
  countdown: "倒数日",
  mode: "切换挂件模式",
};

const AI_BASE_URL_ERROR = "为了安全，AI 智能增强接口地址请使用 https://（本机调试可用 http://localhost 或 http://127.0.0.1）";
const AI_DISABLED_ERROR = "AI 智能增强未开启，请先到设置里开启";
const AI_PLAN_STALE_MESSAGE = "指令已修改，请重新生成计划";
const UPDATE_TIMEOUT_MS = 8000;
const RELEASE_URL_PREFIX = "https://github.com/jugu513/desk-clock/";

function aiCharLen(s: string): number {
  return Array.from(s).length;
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

function shortText(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

const TIMEZONES = [
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Singapore",
  "Asia/Dubai",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Moscow",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Sao_Paulo",
  "Australia/Sydney",
  "Pacific/Auckland",
  "UTC",
];

export async function mountSettings(root: HTMLElement, label: string): Promise<void> {
  let settings: Settings | null = null;
  let stats: Stats = { days: {} };
  let usage: DataUsage | null = null;
  let tab: STab = "general";
  let hotkeyErrors: string[] = [];
  let aiPlan: AiPlan | null = null;
  let aiPlanInstruction = "";
  let aiHistory: AiHistoryEntry[] = [];
  let aiResultMessages: string[] = [];
  let aiDraftInstruction = "";
  let aiModeDraft: "fast" | "standard" | "precise" = "standard";

  root.innerHTML = `
    <div class="app-shell settings-shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">${iconSvg("clock", 18)}</span><span>设置</span></div>
        <nav class="nav">
          <button class="nav-item" data-tab="general">通用</button>
          <button class="nav-item" data-tab="appearance">外观</button>
          <button class="nav-item" data-tab="timer">计时</button>
          <button class="nav-item" data-tab="ai">AI 智能增强</button>
          <button class="nav-item" data-tab="data">数据</button>
          <button class="nav-item" data-tab="about">关于</button>
        </nav>
        <div class="side-foot"><div class="version-line">${APP_NAME} v${APP_VERSION}</div></div>
      </aside>
      <main class="main"><div class="content" id="content"></div></main>
    </div>`;

  const content = $("#content", root);

  async function load(): Promise<void> {
    const boot = await api.bootstrap();
    settings = boot.settings;
    stats = boot.stats || { days: {} };
    applyAppTheme(settings.theme);
    hotkeyErrors = await api.getHotkeyErrors().catch(() => []);
    usage = await api.dataUsage().catch(() => null);
    aiHistory = await api.aiHistoryList().catch(() => []);
    render();
  }

  function setTab(t: STab): void {
    tab = t;
    render();
  }

  let saveQueue: Promise<void> = Promise.resolve();

  function save(patch: Partial<Settings>, message?: string): Promise<void> {
    const run = async (): Promise<void> => {
      if (!settings) return;
      try {
        const saved = await api.saveSettings({ ...settings, ...patch });
        settings = saved;
        applyAppTheme(saved.theme);
        if (message) toast(message);
        render();
      } catch (e) {
        toast(String(e));
      }
    };
    saveQueue = saveQueue.then(run, run);
    return saveQueue;
  }

  function render(): void {
    if (!settings) return;
    root.querySelectorAll<HTMLElement>(".nav-item").forEach((el) => el.classList.toggle("active", el.dataset.tab === tab));
    if (tab === "general") renderGeneral();
    if (tab === "appearance") renderAppearance();
    if (tab === "timer") renderTimer();
    if (tab === "ai") renderAi();
    if (tab === "data") renderData();
    if (tab === "about") renderAbout();
  }

  function renderGeneral(): void {
    const s = settings!;
    content.innerHTML = `
      <header class="topbar"><div><h1>通用</h1><p class="sub">启动、快捷键和数据位置</p></div></header>
      <div class="panel">
        <label class="switch-row"><div><b>开机自启</b><span>在「启动」文件夹放快捷方式，不写注册表</span></div>
          <input type="checkbox" id="set-autostart" ${s.autostart ? "checked" : ""} /></label>
      </div>
      <div class="panel">
        <h3>全局热键</h3>
        <p class="panel-sub">例如 <code>Ctrl+Alt+T</code>，需要包含修饰键（Ctrl / Alt / Shift）。</p>
        <div class="form-grid">
          <label>显示 / 隐藏挂件<input type="text" id="hk-toggle" value="${escapeHtml(s.hotkey_toggle)}" /></label>
          <label>开始 / 暂停番茄钟<input type="text" id="hk-pomodoro" value="${escapeHtml(s.hotkey_pomodoro)}" /></label>
        </div>
        <div class="row-actions"><button class="btn btn-primary" id="save-hotkeys">保存热键</button></div>
        ${hotkeyErrors.length ? `<div class="error-box">${hotkeyErrors.map((e) => `<div>${escapeHtml(e)}</div>`).join("")}</div>` : ""}
      </div>
      <div class="panel">
        <h3>数据</h3>
        <p class="panel-sub">数据目录：<code>${escapeHtml(s.data_dir || usage?.paths.data_dir || "%APPDATA%\\桌面时钟")}</code></p>
        <div class="row-actions"><button class="btn" data-go="data">打开数据管理</button></div>
      </div>`;
  }

  function renderAppearance(): void {
    const s = settings!;
    content.innerHTML = `
      <header class="topbar"><div><h1>外观</h1><p class="sub">挂件样式、配色和时间显示</p></div></header>
      <div class="panel">
        <h3>窗口主题</h3>
        <p class="panel-sub">只影响设置窗口。挂件的配色在下面单独选。</p>
        <div class="seg" id="theme-seg">
          ${(["light", "dark", "system"] as const)
            .map((t) => `<button class="seg-btn ${s.theme === t ? "on" : ""}" data-theme="${t}" aria-pressed="${s.theme === t ? "true" : "false"}">${t === "light" ? "浅色" : t === "dark" ? "深色" : "跟随系统"}</button>`)
            .join("")}
        </div>
      </div>
      <div class="panel">
        <h3>挂件样式</h3>
        <div class="seg" id="style-seg">
          ${(["card", "plain", "minimal"] as const)
            .map((t) => `<button class="seg-btn ${s.widget_style === t ? "on" : ""}" data-style="${t}" aria-pressed="${s.widget_style === t ? "true" : "false"}">${t === "card" ? "卡片" : t === "plain" ? "简洁数字" : "极简"}</button>`)
            .join("")}
        </div>
        <div class="field-row"><span>配色</span><div class="swatches">${WIDGET_COLORS.map(
          (c) => `<button class="swatch ${c.key === s.widget_color ? "on" : ""}" data-color="${c.key}" title="${c.name}" aria-label="${c.name}" aria-pressed="${c.key === s.widget_color ? "true" : "false"}" style="background:${c.bg}"></button>`,
        ).join("")}</div></div>
        <label class="range-row"><span>透明度 <b id="op-val">${Math.round(s.opacity * 100)}%</b></span>
          <input type="range" id="set-opacity" min="0.35" max="1" step="0.01" value="${s.opacity}" /></label>
        <label class="range-row"><span>字号 <b id="font-val">${s.font_size}px</b></span>
          <input type="range" id="set-font" min="20" max="140" step="2" value="${s.font_size}" /></label>
      </div>
      <div class="panel">
        <h3>时间显示</h3>
        <div class="field-row"><span>时间格式</span>
          <div class="seg" id="format-seg">
            <button class="seg-btn ${s.time_format === "24" ? "on" : ""}" data-format="24" aria-pressed="${s.time_format === "24" ? "true" : "false"}">24 小时</button>
            <button class="seg-btn ${s.time_format === "12" ? "on" : ""}" data-format="12" aria-pressed="${s.time_format === "12" ? "true" : "false"}">12 小时</button>
          </div>
        </div>
        <label class="check"><input type="checkbox" id="set-seconds" ${s.show_seconds ? "checked" : ""} /> 显示秒</label>
        <label class="check"><input type="checkbox" id="set-date" ${s.show_date ? "checked" : ""} /> 显示日期</label>
        <label class="check"><input type="checkbox" id="set-weekday" ${s.show_weekday ? "checked" : ""} /> 显示星期</label>
        <label class="check"><input type="checkbox" id="set-lunar" ${s.show_lunar ? "checked" : ""} /> 显示农历</label>
      </div>
      <div class="panel">
        <h3>世界时钟</h3>
        <p class="panel-sub">时钟模式下显示一行各地时间。时区填 IANA 名称，例如 Asia/Tokyo，最多 8 个。</p>
        <div class="wc-list" id="wc-list">
          ${s.world_clocks
            .map(
              (w, i) => `<div class="wc-row">
            <input type="text" class="wc-label" maxlength="24" placeholder="显示名，如 东京" value="${escapeHtml(w.label)}" />
            <input type="text" class="wc-tz" list="tz-options" placeholder="Asia/Tokyo" value="${escapeHtml(w.tz)}" />
            <button class="btn btn-sm" data-wc-del="${i}">删除</button>
          </div>`,
            )
            .join("")}
        </div>
        <datalist id="tz-options">${TIMEZONES.map((z) => `<option value="${z}"></option>`).join("")}</datalist>
        <div class="row-actions"><button class="btn btn-sm" id="add-wc">添加</button></div>
      </div>
      <div class="panel">
        <h3>倒数日</h3>
        <label class="switch-row"><div><b>显示倒数日</b><span>时钟模式下显示距目标日期还有多少天，过期显示已过天数</span></div>
          <input type="checkbox" id="set-countdown-enabled" ${s.countdown.enabled ? "checked" : ""} /></label>
        <div class="form-grid" style="margin-top:12px">
          <label>名称<input type="text" id="set-countdown-label" maxlength="24" placeholder="如 发版" value="${escapeHtml(s.countdown.label)}" /></label>
          <label>目标日期<input type="date" id="set-countdown-date" value="${escapeHtml(s.countdown.date)}" /></label>
        </div>
      </div>`;
  }

  function readWorldClocks(): WorldClock[] {
    return Array.from(content.querySelectorAll<HTMLElement>(".wc-row")).map((row) => ({
      label: (row.querySelector(".wc-label") as HTMLInputElement).value.trim(),
      tz: (row.querySelector(".wc-tz") as HTMLInputElement).value.trim(),
    }));
  }

  function renderStatsPanel(): string {
    const today = stats?.days?.[todayKey()] || { rounds: 0, minutes: 0 };
    const bars = recentDays(stats, 7);
    const max = Math.max(1, ...bars.map((b) => b.rounds));
    return `
      <div class="panel">
        <h3>番茄统计</h3>
        <div class="usage-grid">
          <div><span>今日完成</span><b id="stat-today-rounds">${today.rounds} 轮</b></div>
          <div><span>今日专注</span><b id="stat-today-minutes">${today.minutes} 分钟</b></div>
        </div>
        <div class="bars" id="stats-bars">
          ${bars
            .map(
              (b) => `<div class="bar-col" title="${b.date} · ${b.rounds} 轮 · ${b.minutes} 分钟">
            <div class="bar-track"><div class="bar-fill" style="height:${Math.round((b.rounds / max) * 100)}%"></div></div>
            <span class="bar-val">${b.rounds}</span>
            <span class="bar-label">${b.label}</span>
          </div>`,
            )
            .join("")}
        </div>
        <p class="panel-sub" style="margin-top:10px">最近 7 天完成的轮数。每完成一个工作阶段记 1 轮，专注分钟按工作时长累加。</p>
        <div class="row-actions"><button class="btn" id="clear-stats">清空统计</button></div>
      </div>`;
  }

  function renderTimer(): void {
    const s = settings!;
    content.innerHTML = `
      <header class="topbar"><div><h1>计时</h1><p class="sub">番茄钟时长、轮次和提醒方式</p></div></header>
      <div class="panel">
        <h3>番茄钟</h3>
        <div class="form-grid">
          <label>工作时长（分钟）<input type="number" id="set-work" min="1" max="180" value="${s.pomodoro_work_min}" /></label>
          <label>休息时长（分钟）<input type="number" id="set-break" min="1" max="60" value="${s.pomodoro_break_min}" /></label>
          <label>轮数<input type="number" id="set-rounds" min="1" max="12" value="${s.pomodoro_rounds}" /></label>
          <label>当前任务<input type="text" id="set-pomo-task" maxlength="40" placeholder="可留空" value="${escapeHtml(s.pomo_task)}" /></label>
        </div>
        <p class="panel-sub">一轮 = 工作 + 休息。工作结束自动进入休息，休息结束自动进入下一轮，全部完成后停止。当前任务会显示在挂件的番茄钟里。</p>
      </div>
      ${renderStatsPanel()}
      <div class="panel">
        <h3>提醒</h3>
        <label class="switch-row"><div><b>系统通知</b><span>计时器结束、番茄钟切换时弹 Windows 通知</span></div>
          <input type="checkbox" id="set-notify" ${s.notify ? "checked" : ""} /></label>
        <label class="switch-row"><div><b>提示音</b><span>默认用程序合成的提示音，也可以选自己的音频文件</span></div>
          <input type="checkbox" id="set-sound" ${s.sound ? "checked" : ""} /></label>
        <label class="range-row" style="margin-top:12px"><span>音量 <b id="vol-val">${s.volume}%</b></span>
          <input type="range" id="set-volume" min="0" max="100" step="5" value="${s.volume}" /></label>
        <div class="field-row" style="align-items:flex-start">
          <span style="width:80px;padding-top:6px">自定义提示音</span>
          <div style="flex:1;min-width:0">
            <div class="row-input">
              <input type="text" id="set-sound-file" placeholder="留空用默认提示音" value="${escapeHtml(s.sound_file)}" />
              <button class="btn btn-sm" id="pick-sound">选择文件</button>
              <button class="btn btn-sm" id="preview-sound">试听</button>
              <button class="btn btn-sm" id="clear-sound">清除</button>
            </div>
            <p class="panel-sub" style="margin:6px 0 0">支持 mp3 / wav / ogg / m4a / aac / flac，单个文件不超过 5 MB。</p>
          </div>
        </div>
        <h3 style="margin-top:16px">勿扰时段</h3>
        <p class="panel-sub">时段内到点只弹通知，不响提示音。留空关闭；跨午夜也可以，比如 22:00 到 08:00。</p>
        <div class="form-grid">
          <label>开始<input type="time" id="set-quiet-start" value="${escapeHtml(s.quiet_start)}" /></label>
          <label>结束<input type="time" id="set-quiet-end" value="${escapeHtml(s.quiet_end)}" /></label>
        </div>
      </div>
      <div class="panel">
        <h3>计时器</h3>
        <p class="panel-sub">计时器的时长在挂件里设定，或点 1 / 3 / 5 / 10 / 25 分钟预设。当前默认：<b>${s.timer_h} 时 ${s.timer_m} 分 ${s.timer_s} 秒</b>。</p>
      </div>`;
  }

  function renderAiHistory(): string {
    const list = (aiHistory || []).slice(0, 10);
    if (!list.length) return `<div class="muted-line">还没有操作记录。</div>`;
    return list
      .map((h) => {
        const modeLabel = h.mode === "fast" ? "快速" : h.mode === "precise" ? "精准" : "标准";
        const choice = h.choice && AI_CHOICE_LABELS[h.choice] ? ` · ${AI_CHOICE_LABELS[h.choice]}` : "";
        const msg = (h.messages || []).join("；");
        const status = h.undone ? "已撤回" : h.undoable ? "可撤回" : "不可撤回";
        const undoBtn = !h.undone && h.undoable
          ? `<button class="btn btn-sm" data-ai-undo="${escapeHtml(h.id)}">撤回</button>`
          : "";
        return `<div class="ai-history-row ${h.undone ? "undone" : ""}">
          <div class="ai-history-main">
            <div class="ai-history-head">
              <b>${escapeHtml(h.at)}</b>
              <span>${escapeHtml(modeLabel)}模式${escapeHtml(choice)}</span>
              <span class="ai-history-status">${status}</span>
            </div>
            <div class="ai-history-line" title="${escapeHtml(h.instruction)}">指令：${escapeHtml(shortText(h.instruction || "（无）", 40))}</div>
            <div class="ai-history-line" title="${escapeHtml(msg)}">结果：${escapeHtml(shortText(msg || "已执行", 60))}</div>
            ${(h.undone || !h.undoable) && h.undo_note ? `<div class="ai-history-note">${escapeHtml(h.undo_note)}</div>` : ""}
          </div>
          ${undoBtn}
        </div>`;
      })
      .join("");
  }

  function syncAiPlanDom(): void {
    const box = document.getElementById("ai-plan-box");
    const planEl = document.getElementById("ai-plan");
    const reviewEl = document.getElementById("ai-review");
    const metaEl = document.getElementById("ai-meta");
    const resultEl = document.getElementById("ai-result");
    const confirmBtn = document.getElementById("ai-confirm") as HTMLButtonElement | null;
    if (planEl) planEl.textContent = "";
    if (reviewEl) reviewEl.innerHTML = "";
    metaEl?.remove();
    if (resultEl) resultEl.innerHTML = aiResultMessages.map((m) => `<div>${escapeHtml(m)}</div>`).join("");
    if (confirmBtn) confirmBtn.disabled = true;
    if (box) box.classList.remove("hidden");
  }

  function invalidateAiPlan(message = AI_PLAN_STALE_MESSAGE): void {
    aiPlan = null;
    aiPlanInstruction = "";
    aiResultMessages = [message];
    syncAiPlanDom();
  }

  function renderAi(): void {
    const s = settings!;
    const ai = s.ai || { enabled: true, mode: "standard", base_url: "", model: "", api_key: "" };
    aiModeDraft = ai.mode === "fast" || ai.mode === "precise" ? ai.mode : "standard";
    const planText = aiPlan ? escapeHtml(aiPlan.plan) : "";
    const reviewHtml = aiPlan
      ? `<b class="${aiPlan.authorized ? "ok" : "warn"}">${aiPlan.authorized ? "检查通过" : "需确认"}</b><span>${escapeHtml(aiPlan.review)}</span>`
      : "";
    const choiceLabel = aiPlan?.choice ? AI_CHOICE_LABELS[aiPlan.choice] || aiPlan.choice : "";
    const metaText = aiPlan ? `${choiceLabel ? `类别：${choiceLabel} · ` : ""}${aiPlan.rounds} 轮` : "";
    const metaHtml = aiPlan ? `<div class="ai-meta" id="ai-meta"><span>${escapeHtml(metaText)}</span></div>` : "";
    const resultHtml = aiResultMessages.length
      ? aiResultMessages.map((m) => `<div>${escapeHtml(m)}</div>`).join("")
      : "";
    const showBox = !!aiPlan || aiResultMessages.length > 0;
    content.innerHTML = `
      <header class="topbar"><div><h1>AI 智能增强</h1><p class="sub">用自然语言设置计时器、番茄钟、世界时钟和倒数日</p></div>
        <div class="toolbar"><button class="btn btn-primary" id="save-ai">保存设置</button></div></header>
      <div class="panel">
        <label class="switch-row"><div><b>启用</b><span>关闭后无法生成计划</span></div>
          <input type="checkbox" id="ai-enabled" ${ai.enabled ? "checked" : ""} /></label>
      </div>
      <div class="panel">
        <h3>三档模式</h3>
        <div class="seg" id="ai-mode-seg">
          <button class="seg-btn ${aiModeDraft === "fast" ? "on" : ""}" data-ai-mode="fast" aria-pressed="${aiModeDraft === "fast" ? "true" : "false"}">快速</button>
          <button class="seg-btn ${aiModeDraft === "standard" ? "on" : ""}" data-ai-mode="standard" aria-pressed="${aiModeDraft === "standard" ? "true" : "false"}">标准</button>
          <button class="seg-btn ${aiModeDraft === "precise" ? "on" : ""}" data-ai-mode="precise" aria-pressed="${aiModeDraft === "precise" ? "true" : "false"}">精准</button>
        </div>
        <p class="panel-sub" style="margin-top:10px">快速：一轮完成；标准：生成后复核一轮（默认）；精准：多轮复核直到通过。</p>
      </div>
      <div class="panel">
        <h3>接口</h3>
        <p class="panel-sub">默认用内置免费模型（讯飞星火 <code>lite</code>），和北风、微信读书个人版共用配置，不用填写。要换成自己的模型，填下面三项即可（OpenAI 兼容的 <code>/chat/completions</code> 接口）。</p>
        <div class="form-grid">
          <label>接口地址<input type="text" id="ai-base" placeholder="留空用内置：https://spark-api-open.xf-yun.com/v1" value="${escapeHtml(ai.base_url)}" /></label>
          <label>模型<input type="text" id="ai-model" placeholder="留空用内置：lite" value="${escapeHtml(ai.model)}" /></label>
          <label>密钥<input type="password" id="ai-key" placeholder="留空用内置密钥" value="${escapeHtml(ai.api_key)}" /></label>
        </div>
        <p class="panel-sub">只做纯文本对话，不读图片。密钥只存在本机 <code>settings.json</code>，备份和导出不带密钥。</p>
      </div>
      <div class="panel">
        <h3>快捷指令</h3>
        <p class="panel-sub">用一句话设置计时器、番茄钟、世界时钟或倒数日，确认计划后才会执行。</p>
        <div class="ai-samples">
          <button class="btn btn-sm" data-ai-sample="设置一个 25 分钟计时器">25 分钟计时器</button>
          <button class="btn btn-sm" data-ai-sample="开始 4 轮番茄钟，任务写周报">番茄钟</button>
          <button class="btn btn-sm" data-ai-sample="添加东京世界时钟">东京世界时钟</button>
          <button class="btn btn-sm" data-ai-sample="设置春节倒数日 2027-02-06">春节倒数日</button>
        </div>
        <div class="ai-input-row">
          <textarea class="ai-input" id="ai-input" maxlength="500" placeholder="例如：设置一个 25 分钟计时器">${escapeHtml(aiDraftInstruction)}</textarea>
          <button class="btn btn-primary" id="ai-plan-btn">生成计划</button>
        </div>
        <div class="ai-plan-box ${showBox ? "" : "hidden"}" id="ai-plan-box">
          <div class="ai-label">计划</div>
          <pre class="ai-plan" id="ai-plan">${planText}</pre>
          <div class="ai-review" id="ai-review">${reviewHtml}</div>
          ${metaHtml}
          <div class="row-actions" style="margin-top:10px"><button class="btn btn-primary ai-confirm" id="ai-confirm" ${aiPlan ? "" : "disabled"}>确认执行</button></div>
          <div class="ai-result" id="ai-result">${resultHtml}</div>
        </div>
      </div>
      <div class="panel">
        <h3>操作记录</h3>
        <p class="panel-sub">每次执行都会留一条记录，最多 100 条；可撤回最近的操作，恢复执行前的设置和计时默认值。</p>
        <div class="ai-history" id="ai-history">${renderAiHistory()}</div>
      </div>`;
  }

  function renderData(): void {
    const s = settings!;
    const u = usage;
    content.innerHTML = `
      <header class="topbar"><div><h1>数据</h1><p class="sub">所有内容都在本机，不上传</p></div>
        <div class="toolbar"><button class="btn" id="refresh-usage">刷新占用</button></div></header>
      <div class="panel">
        <h3>占用</h3>
        ${u ? `<div class="usage-grid">
          <div><span>数据目录</span><b>${formatBytes(u.data_bytes)}</b></div>
          <div><span>设置文件</span><b>${formatBytes(u.settings_bytes)}</b></div>
          <div><span>备份</span><b>${u.backup_count} 份 · ${formatBytes(u.backups_bytes)}</b></div>
          <div><span>WebView 缓存</span><b>${formatBytes(u.webview_bytes)}</b></div>
          <div><span>程序占用</span><b>${formatBytes(u.program_bytes)}</b></div>
        </div>` : `<div class="muted-line">正在统计…</div>`}
        <div class="path-list">
          <div><span>数据目录</span><code>${escapeHtml(u?.paths.data_dir || s.data_dir || "")}</code><button class="btn btn-sm" data-folder="data">打开</button></div>
          <div><span>备份目录</span><code>${escapeHtml(u?.paths.backups_dir || "")}</code><button class="btn btn-sm" data-folder="backups">打开</button></div>
          <div><span>缓存目录</span><code>${escapeHtml(u?.paths.webview_dir || "")}</code><button class="btn btn-sm" data-folder="webview">打开</button></div>
        </div>
        <div class="row-actions wrap">
          <button class="btn btn-primary" id="backup-now">立即备份</button>
          <button class="btn" id="export-all">导出全部（zip）</button>
          <button class="btn" id="import-all">导入（zip）</button>
          <button class="btn" id="clear-backups">清理旧备份</button>
          <button class="btn" id="clear-cache">清理 WebView 缓存</button>
        </div>
        <p class="panel-sub" style="margin-top:10px">每天自动备份一次，保留最近 ${s.backup_keep} 份${s.last_backup ? `；上次备份：${escapeHtml(formatDateTime(s.last_backup))}` : ""}。</p>
      </div>
      <div class="panel">
        <h3>修改数据文件夹</h3>
        <p class="panel-sub">默认在 AppData。改到别的文件夹时，请选一个空文件夹，现有备份会一起移过去。</p>
        <div class="row-input"><input type="text" id="new-data-dir" placeholder="例如 D:\\桌面时钟数据" value="${escapeHtml(s.data_dir || "")}" /><button class="btn" id="apply-data-dir">应用</button></div>
      </div>
      <div class="panel danger-zone">
        <h3>卸载</h3>
        <p class="panel-sub">删除桌面、开始菜单、启动文件夹里的快捷方式和程序文件。之后会询问是否同时删除数据。</p>
        <button class="btn btn-danger" id="uninstall-btn">卸载${APP_NAME}</button>
      </div>`;
  }

  function renderAbout(): void {
    content.innerHTML = `
      <header class="topbar"><div><h1>关于</h1><p class="sub">${APP_NAME} v${APP_VERSION}</p></div>
        <div class="toolbar"><button class="btn" id="check-update">检查更新</button></div></header>
      <div class="panel">
        <h3>${APP_NAME}</h3>
        <p class="panel-sub">桌面上的时钟挂件，带计时器和番茄钟。不联网也能用。</p>
        <div class="update-result" id="update-result"></div>
      </div>
      <div class="panel">
        <h3>更新日志</h3>
        ${CHANGELOG.map((c) => `<div class="log-item"><div class="log-head"><b>v${escapeHtml(c.version)}</b><span>${escapeHtml(c.date)}</span></div><ul>${c.items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul></div>`).join("")}
      </div>
      <div class="panel">
        <h3>求打赏</h3>
        <p class="panel-sub">如果它帮到你，可以请我喝杯奶茶。</p>
        <div class="qr-row">
          <img src="/support-wechat.png" alt="微信收款码" data-zoom="微信收款码" />
          <img src="/support-alipay.jpg" alt="支付宝收款码" data-zoom="支付宝收款码" />
        </div>
      </div>
      <div class="panel">
        <h3>其他作品</h3>
        ${OTHER_WORKS.map((w) => `<div class="link-row"><button class="btn btn-sm" data-url="${escapeHtml(w.url)}">${escapeHtml(w.name)}</button></div>`).join("")}
        <p class="panel-sub" style="margin-top:10px">开源协议：MIT</p>
      </div>`;
  }

  function parseVersion(release: { tag_name?: string; name?: string }): string {
    const raw = `${release.tag_name || ""} ${release.name || ""}`;
    const m = /(\d+\.\d+\.\d+)/.exec(raw);
    return m ? m[1] : "";
  }

  function versionNewer(latest: string, current: string): boolean {
    const a = latest.split(".").map(Number);
    const b = current.split(".").map(Number);
    for (let i = 0; i < 3; i++) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    }
    return false;
  }

  async function checkUpdate(): Promise<void> {
    const box = document.getElementById("update-result");
    if (!box) return;
    box.textContent = "正在检查…";
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), UPDATE_TIMEOUT_MS);
    try {
      const res = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" }, signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const latest = parseVersion(data);
      if (latest && versionNewer(latest, APP_VERSION)) {
        const rawUrl = String(data.html_url || "");
        const url = rawUrl.startsWith(RELEASE_URL_PREFIX) ? rawUrl : RELEASES_PAGE;
        box.innerHTML = `发现新版本 v${escapeHtml(latest)} <button class="btn btn-sm" data-url="${escapeHtml(url)}">去下载</button>`;
      } else {
        box.textContent = "已经是最新版本。";
      }
    } catch {
      box.textContent = "检查失败，稍后再试。";
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function openUninstallDialog(): Promise<void> {
    const wrap = document.createElement("div");
    wrap.className = "modal-mask";
    wrap.innerHTML = `
      <div class="modal-box" role="dialog" aria-modal="true">
        <h3>卸载${APP_NAME}</h3>
        <p>将删除快捷方式和程序文件。要同时删除设置和备份吗？</p>
        <div class="modal-actions three">
          <button class="btn" data-v="cancel" data-autofocus>取消</button>
          <button class="btn" data-v="keep">保留数据</button>
          <button class="btn btn-danger" data-v="delete">删除数据</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const box = wrap.querySelector<HTMLElement>(".modal-box")!;
    let onKey: (e: KeyboardEvent) => void;
    let releaseDialog: () => void = () => {};
    const close = () => {
      document.removeEventListener("keydown", onKey);
      releaseDialog();
      wrap.remove();
    };
    onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", onKey);
    wrap.addEventListener("click", (e) => {
      const v = (e.target as HTMLElement).closest("[data-v]")?.getAttribute("data-v");
      if (!v) return;
      close();
      if (v === "cancel") return;
      void (async () => {
        const deleteData = v === "delete";
        const ok = await modalConfirm({
          title: deleteData ? "确认卸载并删除数据" : "确认卸载",
          message: deleteData ? "程序文件和全部设置、备份都会被删除，不能恢复。" : "只删除程序文件和快捷方式，数据保留在数据目录。",
          confirmText: "卸载",
          danger: true,
        });
        if (!ok) return;
        try {
          await api.uninstallApp(deleteData);
        } catch (err) {
          toast(String(err));
        }
      })();
    });
    releaseDialog = setupDialog(box);
  }

  // 点击委托
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const nav = t.closest(".nav-item") as HTMLElement | null;
    if (nav?.dataset.tab) {
      setTab(nav.dataset.tab as STab);
      return;
    }
    const aiModeBtn = t.closest("button[data-ai-mode]") as HTMLElement | null;
    if (aiModeBtn?.dataset.aiMode) {
      const m = aiModeBtn.dataset.aiMode;
      aiModeDraft = m === "fast" || m === "precise" ? m : "standard";
      root.querySelectorAll<HTMLElement>("#ai-mode-seg .seg-btn").forEach((el) => {
        const on = el.dataset.aiMode === aiModeDraft;
        el.classList.toggle("on", on);
        el.setAttribute("aria-pressed", on ? "true" : "false");
      });
      return;
    }
    const aiSample = t.closest("[data-ai-sample]") as HTMLElement | null;
    if (aiSample?.dataset.aiSample) {
      const input = document.getElementById("ai-input") as HTMLTextAreaElement | null;
      if (input) input.value = aiSample.dataset.aiSample;
      aiDraftInstruction = aiSample.dataset.aiSample;
      if (aiPlan) invalidateAiPlan();
      return;
    }
    const go = t.closest("[data-go]") as HTMLElement | null;
    if (go?.dataset.go) {
      setTab(go.dataset.go as STab);
      return;
    }
    const themeBtn = t.closest("button[data-theme]") as HTMLElement | null;
    if (themeBtn?.dataset.theme) {
      void save({ theme: themeBtn.dataset.theme as Settings["theme"] });
      return;
    }
    const styleBtn = t.closest("button[data-style]") as HTMLElement | null;
    if (styleBtn?.dataset.style) {
      void save({ widget_style: styleBtn.dataset.style as Settings["widget_style"] });
      return;
    }
    const formatBtn = t.closest("button[data-format]") as HTMLElement | null;
    if (formatBtn?.dataset.format) {
      void save({ time_format: formatBtn.dataset.format as Settings["time_format"] });
      return;
    }
    const colorBtn = t.closest("button.swatch[data-color]") as HTMLElement | null;
    if (colorBtn?.dataset.color) {
      void save({ widget_color: colorBtn.dataset.color });
      return;
    }
    const folder = t.closest("button[data-folder]") as HTMLElement | null;
    if (folder?.dataset.folder) {
      void api.openFolder(folder.dataset.folder).catch((err) => toast(String(err)));
      return;
    }
    const zoom = t.closest("img[data-zoom]") as HTMLImageElement | null;
    if (zoom) {
      const mask = document.createElement("div");
      mask.className = "modal-mask zoom-mask";
      mask.innerHTML = `<img src="${zoom.src}" alt="${zoom.alt}" />`;
      let onKey: (e: KeyboardEvent) => void;
      const closeZoom = () => {
        document.removeEventListener("keydown", onKey);
        mask.remove();
      };
      onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          closeZoom();
        }
      };
      document.addEventListener("keydown", onKey);
      mask.addEventListener("click", closeZoom);
      document.body.appendChild(mask);
      return;
    }
    const urlBtn = t.closest("button[data-url]") as HTMLElement | null;
    if (urlBtn?.dataset.url) {
      void api.openUrl(urlBtn.dataset.url);
      return;
    }
    const undoBtn = t.closest("[data-ai-undo]") as HTMLElement | null;
    if (undoBtn?.dataset.aiUndo) {
      void (async () => {
        try {
          const msg = await api.aiHistoryUndo(undoBtn.dataset.aiUndo!);
          toast(msg);
          settings = await api.getSettings();
          aiHistory = await api.aiHistoryList().catch(() => aiHistory);
          renderAi();
        } catch (err) {
          toast(String(err));
        }
      })();
      return;
    }
    const wcDel = t.closest("[data-wc-del]") as HTMLElement | null;
    if (wcDel?.dataset.wcDel) {
      const idx = Number(wcDel.dataset.wcDel);
      const next = (settings?.world_clocks || []).filter((_, i) => i !== idx);
      void save({ world_clocks: next }, "已删除");
      return;
    }
    const id = t.id;
    if (id === "add-wc") {
      const list = settings?.world_clocks || [];
      if (list.length >= 8) {
        toast("最多 8 个世界时钟");
        return;
      }
      void save({ world_clocks: [...list, { label: "东京", tz: "Asia/Tokyo" }] }, "已添加");
      return;
    }
    if (id === "pick-sound") {
      void (async () => {
        const path = await api.pickSoundFile();
        if (!path) return;
        void save({ sound_file: path }, "已选择提示音");
      })();
      return;
    }
    if (id === "clear-sound") {
      void save({ sound_file: "" }, "已清除自定义提示音");
      return;
    }
    if (id === "preview-sound" && settings) {
      const fileInput = document.getElementById("set-sound-file") as HTMLInputElement | null;
      const path = fileInput ? fileInput.value.trim() : settings.sound_file;
      void previewSound("timer_done", path, settings.volume);
      return;
    }
    if (id === "clear-stats") {
      void (async () => {
        const ok = await modalConfirm({ title: "清空统计", message: "删除全部番茄钟统计记录，不能恢复。", confirmText: "清空", danger: true });
        if (!ok) return;
        try {
          stats = await api.clearStats();
          toast("统计已清空");
          render();
        } catch (err) {
          toast(String(err));
        }
      })();
      return;
    }
    if (id === "save-ai") {
      const enabled = (document.getElementById("ai-enabled") as HTMLInputElement)?.checked ?? true;
      const base = ((document.getElementById("ai-base") as HTMLInputElement)?.value.trim() || "").replace(/\/+$/, "");
      const model = (document.getElementById("ai-model") as HTMLInputElement)?.value.trim() || "";
      const key = (document.getElementById("ai-key") as HTMLInputElement)?.value.trim() || "";
      if (!validAiBaseUrl(base)) {
        toast(AI_BASE_URL_ERROR);
        return;
      }
      if (aiCharLen(base) > 300) {
        toast("AI 接口地址太长");
        return;
      }
      if (aiCharLen(model) > 60) {
        toast("AI 模型名太长，最多 60 个字符");
        return;
      }
      if (aiCharLen(key) > 200) {
        toast("AI 密钥太长");
        return;
      }
      void save(
        {
          ai: {
            enabled,
            mode: aiModeDraft,
            base_url: base,
            model,
            api_key: key,
          },
        },
        "设置已保存",
      );
      return;
    }
    if (id === "ai-plan-btn") {
      void (async () => {
        const input = document.getElementById("ai-input") as HTMLTextAreaElement | null;
        const instruction = (input?.value || "").trim();
        aiDraftInstruction = instruction;
        if (!instruction) {
          toast("请输入指令");
          return;
        }
        if (settings?.ai && settings.ai.enabled === false) {
          toast(AI_DISABLED_ERROR);
          return;
        }
        try {
          const plan = await api.aiPlanClock(instruction);
          const current = ((document.getElementById("ai-input") as HTMLTextAreaElement | null)?.value || "").trim();
          if (current !== instruction) {
            aiPlan = null;
            aiPlanInstruction = "";
            aiResultMessages = [AI_PLAN_STALE_MESSAGE];
            renderAi();
            toast(AI_PLAN_STALE_MESSAGE);
            return;
          }
          aiPlan = plan;
          aiPlanInstruction = instruction;
          aiResultMessages = [];
          renderAi();
        } catch (err) {
          aiPlan = null;
          aiPlanInstruction = "";
          aiResultMessages = [String(err)];
          renderAi();
          toast(String(err));
        }
      })();
      return;
    }
    if (id === "ai-confirm") {
      void (async () => {
        if (!aiPlan || !aiPlan.plan) {
          toast("请先生成计划");
          return;
        }
        const input = document.getElementById("ai-input") as HTMLTextAreaElement | null;
        const current = (input ? input.value : aiDraftInstruction).trim();
        if (current !== aiPlanInstruction) {
          invalidateAiPlan();
          toast(AI_PLAN_STALE_MESSAGE);
          return;
        }
        try {
          const res = await api.aiApplyClock(aiPlanInstruction, aiPlan);
          aiResultMessages = res.messages && res.messages.length ? res.messages : ["已执行"];
          aiPlan = null;
          aiPlanInstruction = "";
          settings = await api.getSettings();
          aiHistory = await api.aiHistoryList().catch(() => aiHistory);
          renderAi();
          toast(aiResultMessages.join("；"));
        } catch (err) {
          aiResultMessages = [String(err)];
          renderAi();
          toast(String(err));
        }
      })();
      return;
    }
    if (id === "save-hotkeys") {
      void save(
        {
          hotkey_toggle: (document.getElementById("hk-toggle") as HTMLInputElement).value,
          hotkey_pomodoro: (document.getElementById("hk-pomodoro") as HTMLInputElement).value,
        },
        "热键已保存",
      ).then(async () => {
        hotkeyErrors = await api.getHotkeyErrors();
        if (hotkeyErrors.length) toast("有热键注册失败");
        render();
      });
      return;
    }
    if (id === "refresh-usage") {
      void api.dataUsage().then((u) => {
        usage = u;
        render();
      });
      return;
    }
    if (id === "backup-now") {
      void api
        .backupNow()
        .then((p) => {
          toast(`已备份：${p}`);
          return api.dataUsage();
        })
        .then((u) => {
          usage = u;
          render();
        })
        .catch((err) => toast(String(err)));
      return;
    }
    if (id === "export-all") {
      void api.exportAll().then((p) => toast(`已导出：${p}`)).catch((err) => toast(String(err)));
      return;
    }
    if (id === "import-all") {
      void (async () => {
        const path = await api.pickImportPath();
        if (!path) return;
        try {
          const r = await api.importPath(path);
          toast(`已导入，共 ${r.imported} 份设置`);
          settings = await api.getSettings();
          usage = await api.dataUsage().catch(() => usage);
          render();
        } catch (err) {
          toast(String(err));
        }
      })();
      return;
    }
    if (id === "clear-backups") {
      void (async () => {
        const ok = await modalConfirm({ title: "清理旧备份", message: "删除全部备份 zip 文件。", confirmText: "清理", danger: true });
        if (!ok) return;
        await api.clearBackups();
        usage = await api.dataUsage().catch(() => usage);
        toast("备份已清理");
        render();
      })();
      return;
    }
    if (id === "clear-cache") {
      void api
        .clearWebviewCache()
        .then((freed) => {
          toast(`已清理 ${formatBytes(freed)}`);
          return api.dataUsage();
        })
        .then((u) => {
          usage = u;
          render();
        })
        .catch((err) => toast(String(err)));
      return;
    }
    if (id === "apply-data-dir") {
      const dir = (document.getElementById("new-data-dir") as HTMLInputElement).value.trim();
      void (async () => {
        const ok = await modalConfirm({
          title: "修改数据文件夹",
          message: dir ? `把数据移动到：${dir}\n目标必须是空文件夹。` : "恢复默认 AppData 目录（目标需为空）。",
          confirmText: "移动",
        });
        if (!ok) return;
        try {
          settings = await api.setDataDir(dir);
          usage = await api.dataUsage().catch(() => usage);
          toast("数据目录已更新");
          render();
        } catch (err) {
          toast(String(err));
        }
      })();
      return;
    }
    if (id === "uninstall-btn") {
      void openUninstallDialog();
      return;
    }
    if (id === "check-update") {
      void checkUpdate();
      return;
    }
  });

  root.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === "set-autostart") void save({ autostart: t.checked }, "已保存");
    if (t.id === "set-seconds") void save({ show_seconds: t.checked });
    if (t.id === "set-date") void save({ show_date: t.checked });
    if (t.id === "set-weekday") void save({ show_weekday: t.checked });
    if (t.id === "set-lunar") void save({ show_lunar: t.checked });
    if (t.id === "set-notify") void save({ notify: t.checked });
    if (t.id === "set-sound") void save({ sound: t.checked });
    if (t.id === "set-volume") void save({ volume: Math.min(100, Math.max(0, Number(t.value) || 0)) });
    if (t.id === "set-sound-file") void save({ sound_file: t.value.trim() }, "已保存");
    if (t.id === "set-quiet-start") void save({ quiet_start: t.value }, "已保存");
    if (t.id === "set-quiet-end") void save({ quiet_end: t.value }, "已保存");
    if (t.id === "set-pomo-task") void save({ pomo_task: t.value.trim() }, "已保存");
    if (t.id === "set-countdown-enabled" && settings) void save({ countdown: { ...settings.countdown, enabled: t.checked } });
    if (t.id === "set-countdown-label" && settings) void save({ countdown: { ...settings.countdown, label: t.value.trim() } }, "已保存");
    if (t.id === "set-countdown-date" && settings) void save({ countdown: { ...settings.countdown, date: t.value } }, "已保存");
    if (t.classList.contains("wc-label") || t.classList.contains("wc-tz")) {
      void save({ world_clocks: readWorldClocks() }, "已保存");
    }
    if (t.id === "set-font") void save({ font_size: Number(t.value) || 48 });
    if (t.id === "set-work") void save({ pomodoro_work_min: Math.min(180, Math.max(1, Number(t.value) || 25)) }, "已保存");
    if (t.id === "set-break") void save({ pomodoro_break_min: Math.min(60, Math.max(1, Number(t.value) || 5)) }, "已保存");
    if (t.id === "set-rounds") void save({ pomodoro_rounds: Math.min(12, Math.max(1, Number(t.value) || 4)) }, "已保存");
  });

  root.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === "set-opacity") {
      const val = Number(t.value);
      const label = document.getElementById("op-val");
      if (label) label.textContent = `${Math.round(val * 100)}%`;
      if (settings) settings.opacity = val;
    }
    if (t.id === "set-font") {
      const label = document.getElementById("font-val");
      if (label) label.textContent = `${t.value}px`;
    }
    if (t.id === "set-volume") {
      const label = document.getElementById("vol-val");
      if (label) label.textContent = `${t.value}%`;
      if (settings) settings.volume = Math.min(100, Math.max(0, Number(t.value) || 0));
    }
    if (t.classList.contains("ai-input")) {
      aiDraftInstruction = t.value;
      if (aiPlan) invalidateAiPlan();
    }
  });

  root.addEventListener("pointerup", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "set-opacity" && settings) {
      void save({ opacity: settings.opacity });
    }
    if (t.id === "set-volume" && settings) {
      void save({ volume: settings.volume });
    }
  });

  await onEvent("switch-settings-tab", (t: STab) => {
    if (["general", "appearance", "timer", "ai", "data", "about"].includes(t)) setTab(t);
  });
  await onEvent("data-changed", async () => {
    usage = await api.dataUsage().catch(() => usage);
    if (tab === "data") render();
  });
  await onEvent("settings-changed", (s: Settings) => {
    settings = s;
    applyAppTheme(s.theme);
    render();
  });
  await onEvent("stats-changed", (next: Stats) => {
    stats = next || { days: {} };
    if (tab === "timer") render();
  });

  await load();
  setTab("general");
  await windowReady(label);
}
