import { api, onEvent } from "./api";
import { countdownText, todayKey, worldClocksText } from "./extra";
import { lunarLabel, lunarYearLabel } from "./lunar";
import { isQuietNow } from "./quiet";
import { configureSound, playForEvent, setVolume, unlockAudio } from "./sound";
import { applyWidgetTheme } from "./theme";
import type { Settings, Stats, TimerSnapshot } from "./types";
import { $, debounce, iconSvg, toast } from "./ui";
import { currentRect, onMoved, onResized, toWindowState, windowReady } from "./win";

const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const PRESETS = [1, 3, 5, 10, 25];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function fmtRemain(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} 小时`);
  if (m > 0) parts.push(`${m} 分钟`);
  if (s > 0 || parts.length === 0) parts.push(`${s} 秒`);
  return parts.join(" ");
}

export async function mountWidget(root: HTMLElement, label: string): Promise<void> {
  const boot = await api.bootstrap();
  let settings: Settings = boot.settings;
  let timer: TimerSnapshot = boot.timer;
  let stats: Stats = boot.stats || { days: {} };
  let lastClockKey = "";

  root.innerHTML = `
    <div class="w-shell" data-style="card" data-mode="clock">
      <div class="w-card" data-tauri-drag-region>
        <div class="w-bar">
          <button class="w-btn" data-act="mode" data-mode="clock" title="时钟" aria-label="时钟模式" aria-pressed="false">${iconSvg("clock", 14)}</button>
          <button class="w-btn" data-act="mode" data-mode="timer" title="计时器" aria-label="计时器模式" aria-pressed="false">${iconSvg("timer", 14)}</button>
          <button class="w-btn" data-act="mode" data-mode="pomodoro" title="番茄钟" aria-label="番茄钟模式" aria-pressed="false">${iconSvg("tomato", 14)}</button>
          <span class="w-spacer" data-tauri-drag-region></span>
          <button class="w-btn" data-act="settings" title="设置" aria-label="设置">${iconSvg("gear", 14)}</button>
          <button class="w-btn" data-act="hide" title="隐藏挂件" aria-label="隐藏挂件">${iconSvg("hide", 14)}</button>
        </div>
        <div class="w-main" data-tauri-drag-region>
          <div class="w-clock">
            <div class="w-time" data-tauri-drag-region>
              <span class="t-hm" data-tauri-drag-region></span><span class="t-sec" data-tauri-drag-region></span><span class="t-suffix" data-tauri-drag-region></span>
            </div>
            <div class="w-date" data-tauri-drag-region></div>
            <div class="w-world hidden" data-tauri-drag-region></div>
            <div class="w-countdown hidden" data-tauri-drag-region></div>
          </div>
          <div class="w-timer hidden">
            <div class="w-time w-remain" data-tauri-drag-region><span class="t-remain" data-tauri-drag-region></span></div>
            <div class="w-status" data-tauri-drag-region></div>
            <div class="w-presets">
              ${PRESETS.map((m) => `<button class="chip" data-preset="${m}">${m} 分</button>`).join("")}
            </div>
            <div class="w-inputs">
              <input type="number" class="in-h" min="0" max="99" inputmode="numeric" aria-label="小时" />
              <span>时</span>
              <input type="number" class="in-m" min="0" max="59" inputmode="numeric" aria-label="分钟" />
              <span>分</span>
              <input type="number" class="in-s" min="0" max="59" inputmode="numeric" aria-label="秒" />
              <span>秒</span>
              <button class="w-btn-sm" data-act="timer-set">设定</button>
            </div>
            <div class="w-actions">
              <button class="w-primary" data-act="timer-toggle"><span class="ico"></span><span class="lbl">开始</span></button>
              <button class="w-btn-text" data-act="timer-reset">重置</button>
            </div>
          </div>
          <div class="w-pomo hidden">
            <div class="w-time w-remain" data-tauri-drag-region><span class="t-remain" data-tauri-drag-region></span></div>
            <div class="w-status" data-tauri-drag-region></div>
            <div class="w-task-row"><input class="w-task-input" type="text" maxlength="40" placeholder="当前任务（可留空）" aria-label="当前任务" /></div>
            <div class="w-pomo-stats" data-tauri-drag-region></div>
            <div class="w-dots"></div>
            <div class="w-actions">
              <button class="w-primary" data-act="pomo-toggle"><span class="ico"></span><span class="lbl">开始</span></button>
              <button class="w-btn-text" data-act="pomo-skip">跳过</button>
              <button class="w-btn-text" data-act="pomo-reset">重置</button>
            </div>
          </div>
        </div>
      </div>
    </div>`;

  const shell = $(".w-shell", root);
  const clockEl = $(".w-clock", root);
  const timerEl = $(".w-timer", root);
  const pomoEl = $(".w-pomo", root);
  const hmEl = $(".t-hm", root);
  const secEl = $(".t-sec", root);
  const suffixEl = $(".t-suffix", root);
  const dateEl = $(".w-date", root);
  const worldEl = $(".w-world", root);
  const countdownEl = $(".w-countdown", root);
  const taskInput = $(".w-task-input", root) as HTMLInputElement;
  const inH = $(".in-h", root) as HTMLInputElement;
  const inM = $(".in-m", root) as HTMLInputElement;
  const inS = $(".in-s", root) as HTMLInputElement;

  function applyVisual(): void {
    applyWidgetTheme(shell, settings.widget_color, settings.opacity, settings.widget_style);
    shell.style.setProperty("--w-font", `${settings.font_size}px`);
  }

  function applySound(): void {
    setVolume(settings.volume);
    void configureSound(settings.sound_file);
  }

  function renderClock(): void {
    const d = new Date();
    let h = d.getHours();
    let suffix = "";
    if (settings.time_format === "12") {
      suffix = h < 12 ? "上午" : "下午";
      h = h % 12;
      if (h === 0) h = 12;
    }
    const hm = `${pad(h)}:${pad(d.getMinutes())}`;
    const sec = settings.show_seconds ? `:${pad(d.getSeconds())}` : "";
    const dateParts: string[] = [];
    if (settings.show_date) dateParts.push(`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`);
    if (settings.show_weekday) dateParts.push(WEEKDAYS[d.getDay()]);
    if (settings.show_lunar) {
      const l = lunarLabel(d);
      if (l) dateParts.push(l);
    }
    const dateText = dateParts.join(" ");
    const worldText = worldClocksText(settings.world_clocks, d);
    const countText = countdownText(settings.countdown, d);
    const key = `${hm}|${sec}|${suffix}|${dateText}|${worldText}|${countText}|${settings.show_lunar ? d.toDateString() : ""}`;
    if (key === lastClockKey) return;
    lastClockKey = key;
    hmEl.textContent = hm;
    secEl.textContent = sec;
    secEl.classList.toggle("hidden", !sec);
    suffixEl.textContent = suffix;
    suffixEl.classList.toggle("hidden", !suffix);
    dateEl.textContent = dateText;
    dateEl.classList.toggle("hidden", !dateText);
    worldEl.textContent = worldText;
    worldEl.classList.toggle("hidden", !worldText);
    countdownEl.textContent = countText;
    countdownEl.classList.toggle("hidden", !countText);
    if (settings.show_lunar) {
      const yl = lunarYearLabel(d);
      if (yl) dateEl.title = yl;
    } else {
      dateEl.removeAttribute("title");
    }
  }

  function fillTimerInputs(force = true): void {
    const active = document.activeElement;
    if (!force && (active === inH || active === inM || active === inS)) return;
    inH.value = String(settings.timer_h);
    inM.value = String(settings.timer_m);
    inS.value = String(settings.timer_s);
  }

  function fillPomoTask(force = true): void {
    if (!force && document.activeElement === taskInput) return;
    if (taskInput.value !== (settings.pomo_task || "")) taskInput.value = settings.pomo_task || "";
  }

  function renderMode(): void {
    shell.dataset.mode = timer.mode;
    clockEl.classList.toggle("hidden", timer.mode !== "clock");
    timerEl.classList.toggle("hidden", timer.mode !== "timer");
    pomoEl.classList.toggle("hidden", timer.mode !== "pomodoro");
    shell.querySelectorAll<HTMLElement>(".w-bar [data-act='mode']").forEach((btn) => {
      const on = btn.dataset.mode === timer.mode;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function setPrimary(btn: HTMLElement, running: boolean, label: string): void {
    btn.querySelector(".ico")!.innerHTML = iconSvg(running ? "pause" : "play", 13);
    btn.querySelector(".lbl")!.textContent = label;
  }

  function renderTimer(): void {
    const remain = timer.timer_remaining_ms;
    const total = timer.timer_total_ms;
    $(".w-timer .t-remain", root).textContent = fmtRemain(remain);
    let status = "";
    if (timer.timer_running) status = "计时中";
    else if (remain === 0) status = "时间到";
    else if (remain < total) status = "已暂停";
    else status = `共 ${fmtDuration(total)}`;
    $(".w-timer .w-status", root).textContent = status;
    const btn = $(".w-timer [data-act='timer-toggle']", root);
    if (timer.timer_running) setPrimary(btn, true, "暂停");
    else if (timer.timer_started && remain > 0) setPrimary(btn, false, "继续");
    else setPrimary(btn, false, "开始");
  }

  function renderPomoStats(): void {
    const day = stats?.days?.[todayKey()] || { rounds: 0, minutes: 0 };
    $(".w-pomo-stats", root).textContent = `今日 ${day.rounds} 轮 · ${day.minutes} 分钟`;
  }

  function renderPomo(): void {
    const remain = timer.pomo_remaining_ms;
    const phase = timer.pomo_phase;
    $(".w-pomo .t-remain", root).textContent = fmtRemain(remain);
    let status = "";
    if (timer.pomo_done) status = "全部完成，休息一下";
    else if (phase === "work") status = `第 ${timer.pomo_round} / ${timer.pomo_rounds} 轮 · 工作`;
    else status = `第 ${timer.pomo_round} / ${timer.pomo_rounds} 轮 · 休息`;
    const task = (settings.pomo_task || "").trim();
    if (task) status = `${status} · ${task}`;
    $(".w-pomo .w-status", root).textContent = status;
    const dots: string[] = [];
    for (let i = 1; i <= timer.pomo_rounds; i++) {
      let cls = "dot";
      if (i < timer.pomo_round || timer.pomo_done) cls += " done";
      else if (i === timer.pomo_round) cls += phase === "break" ? " done now-break" : " now";
      dots.push(`<span class="${cls}"></span>`);
    }
    $(".w-dots", root).innerHTML = dots.join("");
    renderPomoStats();
    const btn = $(".w-pomo [data-act='pomo-toggle']", root);
    if (timer.pomo_running) setPrimary(btn, true, "暂停");
    else if (timer.pomo_started && !timer.pomo_done && remain > 0) setPrimary(btn, false, "继续");
    else setPrimary(btn, false, "开始");
  }

  function renderAll(): void {
    applyVisual();
    renderMode();
    renderClock();
    renderTimer();
    renderPomo();
  }

  async function act(fn: () => Promise<TimerSnapshot>): Promise<void> {
    try {
      timer = await fn();
      renderMode();
      renderTimer();
      renderPomo();
    } catch (e) {
      toast(String(e));
    }
  }

  shell.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const modeBtn = t.closest("[data-act='mode']") as HTMLElement | null;
    if (modeBtn?.dataset.mode) {
      void (async () => {
        try {
          timer = await api.setMode(modeBtn.dataset.mode!);
          renderMode();
          renderTimer();
          renderPomo();
          if (timer.mode === "timer") fillTimerInputs();
          if (timer.mode === "pomodoro") fillPomoTask();
        } catch (err) {
          toast(String(err));
        }
      })();
      return;
    }
    const preset = t.closest("[data-preset]") as HTMLElement | null;
    if (preset?.dataset.preset) {
      void act(() => api.timerSet(0, Number(preset.dataset.preset), 0));
      return;
    }
    const btn = t.closest("[data-act]") as HTMLElement | null;
    if (!btn) return;
    switch (btn.dataset.act) {
      case "settings":
        void api.openSettings().catch((err) => toast(String(err)));
        break;
      case "hide":
        void api.hideWidget().catch((err) => toast(String(err)));
        break;
      case "timer-set": {
        const h = Math.min(99, Math.max(0, Math.floor(Number(inH.value) || 0)));
        const m = Math.min(59, Math.max(0, Math.floor(Number(inM.value) || 0)));
        const s = Math.min(59, Math.max(0, Math.floor(Number(inS.value) || 0)));
        if (h === 0 && m === 0 && s === 0) {
          toast("时间不能为 0");
          return;
        }
        void act(() => api.timerSet(h, m, s));
        break;
      }
      case "timer-toggle":
        void act(() => api.timerToggle());
        break;
      case "timer-reset":
        void act(() => api.timerReset());
        break;
      case "pomo-toggle":
        void act(() => api.pomodoroToggle());
        break;
      case "pomo-skip":
        void act(() => api.pomodoroSkip());
        break;
      case "pomo-reset":
        void act(() => api.pomodoroReset());
        break;
      default:
        break;
    }
  });

  shell.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.target === inH || e.target === inM || e.target === inS)) {
      e.preventDefault();
      (shell.querySelector("[data-act='timer-set']") as HTMLElement | null)?.click();
    }
    if (e.key === "Enter" && e.target === taskInput) {
      e.preventDefault();
      taskInput.blur();
    }
  });

  taskInput.addEventListener("change", () => {
    void (async () => {
      try {
        settings = await api.setPomoTask(taskInput.value);
        fillPomoTask(true);
        renderPomo();
      } catch (err) {
        toast(String(err));
      }
    })();
  });

  // 首次交互解锁 WebAudio
  document.addEventListener("pointerdown", unlockAudio, { once: true });
  document.addEventListener("keydown", unlockAudio, { once: true });

  // 时钟每秒刷新
  window.setInterval(renderClock, 250);

  // 事件
  await onEvent("timer-state", (snap: TimerSnapshot) => {
    const modeChanged = snap.mode !== timer.mode;
    timer = snap;
    if (modeChanged) {
      renderMode();
      if (timer.mode === "timer") fillTimerInputs();
      if (timer.mode === "pomodoro") fillPomoTask();
    }
    renderTimer();
    renderPomo();
  });
  await onEvent("timer-event", (payload: { kind?: string; quiet?: boolean }) => {
    const kind = payload?.kind || "";
    if (kind) shell.dataset.lastEvent = kind;
    const quiet = typeof payload?.quiet === "boolean" ? payload.quiet : isQuietNow(settings.quiet_start, settings.quiet_end);
    shell.dataset.lastQuiet = quiet ? "1" : "0";
    if (settings.sound && !quiet) playForEvent(kind);
    const card = $(".w-card", root);
    card.classList.remove("flash");
    void card.offsetWidth;
    card.classList.add("flash");
  });
  await onEvent("stats-changed", (next: Stats) => {
    stats = next || { days: {} };
    renderPomoStats();
  });
  await onEvent("settings-changed", (s: Settings) => {
    settings = s;
    applyVisual();
    applySound();
    lastClockKey = "";
    renderClock();
    fillTimerInputs(false);
    fillPomoTask(false);
    renderPomo();
  });

  // 窗口位置记忆
  const saveWin = debounce(async () => {
    const rect = await currentRect();
    if (!rect) return;
    await api.setWidgetWindowState(toWindowState(rect)).catch(() => {});
  }, 350);
  await onMoved(() => void saveWin());
  await onResized(() => void saveWin());

  renderAll();
  fillTimerInputs();
  fillPomoTask();
  applySound();
  await windowReady(label);

  // 供测试与调试查看
  root.dataset.ready = "1";
}
