export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function $(sel: string, root: ParentNode = document): HTMLElement {
  const el = root.querySelector(sel);
  if (!el) throw new Error(`missing element: ${sel}`);
  return el as HTMLElement;
}

export function $all(sel: string, root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll(sel)) as HTMLElement[];
}

export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void {
  let timer: number | undefined;
  return (...args: A) => {
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), ms);
  };
}

let toastTimer: number | undefined;
export function toast(message: string, ms = 2200): void {
  let node = document.getElementById("app-toast");
  if (!node) {
    node = document.createElement("div");
    node.id = "app-toast";
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.classList.add("show");
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node?.classList.remove("show"), ms);
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const dialogStack: HTMLElement[] = [];
let dialogTitleSeq = 0;

function ensureDialogLabel(box: HTMLElement): void {
  if (box.hasAttribute("aria-label") || box.hasAttribute("aria-labelledby")) return;
  const heading = box.querySelector<HTMLElement>("h2, h3");
  if (!heading) return;
  if (!heading.id) {
    dialogTitleSeq += 1;
    heading.id = `dialog-title-${dialogTitleSeq}`;
  }
  box.setAttribute("aria-labelledby", heading.id);
}

export function setupDialog(box: HTMLElement): () => void {
  ensureDialogLabel(box);
  const previous = document.activeElement as HTMLElement | null;
  const focusables = (): HTMLElement[] =>
    Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => el.getClientRects().length > 0);
  if (!box.hasAttribute("tabindex")) box.setAttribute("tabindex", "-1");
  const initial = box.querySelector<HTMLElement>("[data-autofocus]") || focusables()[0] || box;
  initial.focus();

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== "Tab") return;
    if (dialogStack[dialogStack.length - 1] !== box) return;
    const list = focusables();
    if (!list.length) {
      e.preventDefault();
      box.focus();
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    const index = active ? list.indexOf(active) : -1;
    if (index === -1) {
      e.preventDefault();
      (e.shiftKey ? list[list.length - 1] : list[0]).focus();
      return;
    }
    if (e.shiftKey && index === 0) {
      e.preventDefault();
      list[list.length - 1].focus();
    } else if (!e.shiftKey && index === list.length - 1) {
      e.preventDefault();
      list[0].focus();
    }
  };

  const onFocusIn = (e: FocusEvent): void => {
    if (dialogStack[dialogStack.length - 1] !== box) return;
    const target = e.target as Node | null;
    if (target && box.contains(target)) return;
    (focusables()[0] || box).focus();
  };

  dialogStack.push(box);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("focusin", onFocusIn);

  return () => {
    const idx = dialogStack.lastIndexOf(box);
    if (idx >= 0) dialogStack.splice(idx, 1);
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("focusin", onFocusIn);
    if (previous && previous.isConnected && typeof previous.focus === "function") previous.focus();
  };
}

export function modalConfirm(opts: { title: string; message: string; confirmText?: string; cancelText?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal-mask";
    wrap.innerHTML = `
      <div class="modal-box" role="dialog" aria-modal="true">
        <h3>${escapeHtml(opts.title)}</h3>
        <p>${escapeHtml(opts.message)}</p>
        <div class="modal-actions">
          <button class="btn" data-v="0">${escapeHtml(opts.cancelText || "取消")}</button>
          <button class="btn ${opts.danger ? "btn-danger" : "btn-primary"}" data-v="1" data-autofocus>${escapeHtml(opts.confirmText || "确定")}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const box = wrap.querySelector<HTMLElement>(".modal-box")!;
    let onKey: (e: KeyboardEvent) => void;
    let releaseDialog: () => void = () => {};
    const done = (v: boolean) => {
      document.removeEventListener("keydown", onKey);
      releaseDialog();
      wrap.remove();
      resolve(v);
    };
    onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        done(false);
      }
    };
    document.addEventListener("keydown", onKey);
    wrap.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t === wrap) done(false);
      const v = t.closest("[data-v]")?.getAttribute("data-v");
      if (v === "0") done(false);
      if (v === "1") done(true);
    });
    releaseDialog = setupDialog(box);
  });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function iconSvg(name: string, size = 16): string {
  const paths: Record<string, string> = {
    clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
    timer: '<circle cx="8" cy="9" r="5.5"/><path d="M8 1.5v2M5.5 1.5h5M8 6.5V9l2 1.2"/>',
    tomato: '<path d="M8 4.5c-3 0-5.5 2-5.5 5s2.5 5 5.5 5 5.5-2 5.5-5-2.5-5-5.5-5Z"/><path d="M8 4.5c-.6-1.6-2-2.4-3.4-2.4M8 4.5c.6-1.6 2-2.4 3.4-2.4M8 4.5V2.2"/>',
    gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4"/>',
    hide: '<path d="M2 2l12 12M6.5 4.2A7 7 0 0 1 8 4c4.5 0 7 4 7 4a12 12 0 0 1-2.6 3M4.2 5.4A12 12 0 0 0 1 8s2.5 4 7 4c.7 0 1.4-.1 2-.3"/>',
    play: '<path d="M5 3.5l7 4.5-7 4.5v-9Z"/>',
    pause: '<path d="M5.5 3.5v9M10.5 3.5v9"/>',
    reset: '<path d="M3 8a5 5 0 1 0 1.6-3.7M3 3v2.5h2.5"/>',
    skip: '<path d="M4 3.5l6 4.5-6 4.5v-9ZM11.5 3.5v9"/>',
    close: '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>',
    folder: '<path d="M1.8 4.2h4.4l1.2 1.5h6.8v7.5H1.8V4.2Z"/>',
  };
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ""}</svg>`;
}
