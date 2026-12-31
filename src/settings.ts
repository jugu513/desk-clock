import { api, onEvent } from "./api";
import { APP_NAME, APP_VERSION, CHANGELOG, OTHER_WORKS, RELEASES_API, RELEASES_PAGE } from "./config";
import { applyAppTheme, WIDGET_COLORS } from "./theme";
import type { DataUsage, Settings } from "./types";
import { $, escapeHtml, formatBytes, formatDateTime, iconSvg, modalConfirm, toast } from "./ui";
import { windowReady } from "./win";

type STab = "general" | "appearance" | "timer" | "data" | "about";

export async function mountSettings(root: HTMLElement, label: string): Promise<void> {
  let settings: Settings | null = null;
  let usage: DataUsage | null = null;
  let tab: STab = "general";
  let hotkeyErrors: string[] = [];

  root.innerHTML = `
    <div class="app-shell settings-shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">${iconSvg("clock", 18)}</span><span>设置</span></div>
        <nav class="nav">
          <button class="nav-item" data-tab="general">通用</button>
          <button class="nav-item" data-tab="appearance">外观</button>
          <button class="nav-item" data-tab="timer">计时</button>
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
    applyAppTheme(settings.theme);
    hotkeyErrors = await api.getHotkeyErrors().catch(() => []);
    usage = await api.dataUsage().catch(() => null);
    render();
  }

  function setTab(t: STab): void {
    tab = t;
    render();
  }

  async function save(patch: Partial<Settings>, message?: string): Promise<void> {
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
  }

  function render(): void {
    if (!settings) return;
    root.querySelectorAll<HTMLElement>(".nav-item").forEach((el) => el.classList.toggle("active", el.dataset.tab === tab));
    if (tab === "general") renderGeneral();
    if (tab === "appearance") renderAppearance();
    if (tab === "timer") renderTimer();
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
            .map((t) => `<button class="seg-btn ${s.theme === t ? "on" : ""}" data-theme="${t}">${t === "light" ? "浅色" : t === "dark" ? "深色" : "跟随系统"}</button>`)
            .join("")}
        </div>
      </div>
      <div class="panel">
        <h3>挂件样式</h3>
        <div class="seg" id="style-seg">
          ${(["card", "plain", "minimal"] as const)
            .map((t) => `<button class="seg-btn ${s.widget_style === t ? "on" : ""}" data-style="${t}">${t === "card" ? "卡片" : t === "plain" ? "简洁数字" : "极简"}</button>`)
            .join("")}
        </div>
        <div class="field-row"><span>配色</span><div class="swatches">${WIDGET_COLORS.map(
          (c) => `<button class="swatch ${c.key === s.widget_color ? "on" : ""}" data-color="${c.key}" title="${c.name}" style="background:${c.bg}"></button>`,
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
            <button class="seg-btn ${s.time_format === "24" ? "on" : ""}" data-format="24">24 小时</button>
            <button class="seg-btn ${s.time_format === "12" ? "on" : ""}" data-format="12">12 小时</button>
          </div>
        </div>
        <label class="check"><input type="checkbox" id="set-seconds" ${s.show_seconds ? "checked" : ""} /> 显示秒</label>
        <label class="check"><input type="checkbox" id="set-date" ${s.show_date ? "checked" : ""} /> 显示日期</label>
        <label class="check"><input type="checkbox" id="set-weekday" ${s.show_weekday ? "checked" : ""} /> 显示星期</label>
        <label class="check"><input type="checkbox" id="set-lunar" ${s.show_lunar ? "checked" : ""} /> 显示农历</label>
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
        </div>
        <p class="panel-sub">一轮 = 工作 + 休息。工作结束自动进入休息，休息结束自动进入下一轮，全部完成后停止。</p>
      </div>
      <div class="panel">
        <h3>提醒</h3>
        <label class="switch-row"><div><b>系统通知</b><span>计时器结束、番茄钟切换时弹 Windows 通知</span></div>
          <input type="checkbox" id="set-notify" ${s.notify ? "checked" : ""} /></label>
        <label class="switch-row"><div><b>提示音</b><span>程序自己合成提示音，不需要音频文件</span></div>
          <input type="checkbox" id="set-sound" ${s.sound ? "checked" : ""} /></label>
      </div>
      <div class="panel">
        <h3>计时器</h3>
        <p class="panel-sub">计时器的时长在挂件里设定，或点 1 / 3 / 5 / 10 / 25 分钟预设。当前默认：<b>${s.timer_h} 时 ${s.timer_m} 分 ${s.timer_s} 秒</b>。</p>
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
    try {
      const res = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const latest = parseVersion(data);
      if (latest && versionNewer(latest, APP_VERSION)) {
        box.innerHTML = `发现新版本 v${escapeHtml(latest)} <button class="btn btn-sm" data-url="${escapeHtml(String(data.html_url || RELEASES_PAGE))}">去下载</button>`;
      } else {
        box.textContent = "已经是最新版本。";
      }
    } catch {
      box.textContent = "检查失败，稍后再试。";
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
          <button class="btn" data-v="cancel">取消</button>
          <button class="btn" data-v="keep">保留数据</button>
          <button class="btn btn-danger" data-v="delete">删除数据</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    wrap.addEventListener("click", (e) => {
      const v = (e.target as HTMLElement).closest("[data-v]")?.getAttribute("data-v");
      if (!v) return;
      wrap.remove();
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
  }

  // 点击委托
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const nav = t.closest(".nav-item") as HTMLElement | null;
    if (nav?.dataset.tab) {
      setTab(nav.dataset.tab as STab);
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
      mask.addEventListener("click", () => mask.remove());
      document.body.appendChild(mask);
      return;
    }
    const urlBtn = t.closest("button[data-url]") as HTMLElement | null;
    if (urlBtn?.dataset.url) {
      void api.openUrl(urlBtn.dataset.url);
      return;
    }
    const id = t.id;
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
  });

  root.addEventListener("pointerup", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "set-opacity" && settings) {
      void save({ opacity: settings.opacity });
    }
  });

  await onEvent("switch-settings-tab", (t: STab) => {
    if (["general", "appearance", "timer", "data", "about"].includes(t)) setTab(t);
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

  await load();
  setTab("general");
  await windowReady(label);
}
