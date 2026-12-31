use crate::models::{Settings, WindowState};
use crate::AppState;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

pub const WIDGET_LABEL: &str = "widget";
pub const SETTINGS_LABEL: &str = "settings";
pub const WIDGET_DEFAULT_W: f64 = 300.0;
pub const WIDGET_MIN_W: f64 = 200.0;
pub const WIDGET_MIN_H: f64 = 100.0;

/// 各模式下的推荐高度（逻辑像素）；时钟模式按世界时钟 / 倒数日是否显示加高
pub fn mode_height(mode: &str, settings: &Settings) -> f64 {
    match mode {
        "timer" => 236.0,
        "pomodoro" => 252.0,
        _ => {
            let mut h = 140.0;
            if !settings.world_clocks.is_empty() {
                h += 24.0;
            }
            if settings.countdown.enabled && !settings.countdown.date.is_empty() {
                h += 24.0;
            }
            h
        }
    }
}

fn work_area_of(m: &tauri::window::Monitor) -> (i32, i32, u32, u32) {
    let wa = m.work_area();
    (wa.position.x, wa.position.y, wa.size.width, wa.size.height)
}

fn monitor_info_at(app: &AppHandle, x: i32, y: i32) -> (String, f64) {
    let monitors = app.available_monitors().unwrap_or_default();
    for m in &monitors {
        let pos = m.position();
        let size = m.size();
        let inside = x >= pos.x
            && y >= pos.y
            && x < pos.x + size.width as i32
            && y < pos.y + size.height as i32;
        if inside {
            return (m.name().cloned().unwrap_or_default(), m.scale_factor());
        }
    }
    match app.primary_monitor().ok().flatten() {
        Some(m) => (m.name().cloned().unwrap_or_default(), m.scale_factor()),
        None => (String::new(), 1.0),
    }
}

/// 校验并夹取窗口位置。显示器不在了就回到主屏工作区。
/// 默认尺寸与最小尺寸都按逻辑像素给，内部按显示器缩放换算成物理像素。
pub fn clamp_rect(
    app: &AppHandle,
    state: Option<&WindowState>,
    default_logical: (f64, f64),
    min_logical: (f64, f64),
    mode: &str,
) -> (i32, i32, u32, u32) {
    let monitors = app.available_monitors().unwrap_or_default();
    let primary = app.primary_monitor().ok().flatten();

    let primary_wa = primary
        .as_ref()
        .map(work_area_of)
        .or_else(|| monitors.first().map(work_area_of))
        .unwrap_or((0, 0, 1920, 1040));

    let _ = mode;
    let Some(st) = state else {
        let scale = primary.as_ref().map(|m| m.scale_factor()).unwrap_or(1.0);
        let (px, py, pw, ph) = primary_wa;
        let w = ((default_logical.0 * scale).round() as u32).clamp((min_logical.0 * scale) as u32, pw.max(1));
        let h = ((default_logical.1 * scale).round() as u32).clamp((min_logical.1 * scale) as u32, ph.max(1));
        let margin = (40.0 * scale).round() as i32;
        let x = px + pw.saturating_sub(w + margin as u32) as i32;
        let y = py + margin;
        return (x, y, w, h);
    };

    let chosen = monitors
        .iter()
        .find(|m| m.name().map(|n| n == &st.monitor).unwrap_or(false))
        .or_else(|| {
            let cx = st.x + st.w as i32 / 2;
            let cy = st.y + st.h as i32 / 2;
            monitors.iter().find(|m| {
                let p = m.position();
                let s = m.size();
                cx >= p.x && cy >= p.y && cx < p.x + s.width as i32 && cy < p.y + s.height as i32
            })
        })
        .or(primary.as_ref())
        .or_else(|| monitors.first());

    let Some(mon) = chosen else {
        let (px, py, pw, ph) = primary_wa;
        let min_w = (min_logical.0 * st.scale) as u32;
        let min_h = (min_logical.1 * st.scale) as u32;
        let w = st.w.clamp(min_w, pw.max(min_w));
        let h = st.h.clamp(min_h, ph.max(min_h));
        let x = st.x.clamp(px, px + pw.saturating_sub(w) as i32);
        let y = st.y.clamp(py, py + ph.saturating_sub(h) as i32);
        return (x, y, w, h);
    };

    let cur = mon.scale_factor();
    let mut w = st.w;
    let mut h = st.h;
    if st.scale > 0.0 && (cur - st.scale).abs() > 0.01 {
        let ratio = cur / st.scale;
        w = ((w as f64) * ratio).round() as u32;
        h = ((h as f64) * ratio).round() as u32;
    }

    let (mx, my, mw, mh) = work_area_of(mon);
    let min_w = (min_logical.0 * cur) as u32;
    let min_h = (min_logical.1 * cur) as u32;
    w = w.clamp(min_w.min(mw.max(1)), mw.max(1));
    h = h.clamp(min_h.min(mh.max(1)), mh.max(1));
    let x = st.x.clamp(mx, mx + mw.saturating_sub(w) as i32);
    let y = st.y.clamp(my, my + mh.saturating_sub(h) as i32);
    (x, y, w, h)
}

pub fn create_widget_window(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(WIDGET_LABEL) {
        let _ = win.show();
        return Ok(());
    }
    let (x, y, w, h) = clamp_rect(
        app,
        settings.widget_window.as_ref(),
        (WIDGET_DEFAULT_W, mode_height(&settings.mode, settings)),
        (WIDGET_MIN_W, WIDGET_MIN_H),
        &settings.mode,
    );
    let (monitor_name, scale) = monitor_info_at(app, x, y);
    let builder = WebviewWindowBuilder::new(app, WIDGET_LABEL, WebviewUrl::App("index.html".into()))
        .title("桌面时钟")
        .inner_size(w as f64 / scale, h as f64 / scale)
        .position(x as f64 / scale, y as f64 / scale)
        .min_inner_size(WIDGET_MIN_W, WIDGET_MIN_H)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .resizable(true)
        .visible(false);
    #[cfg(windows)]
    let builder = builder.no_redirection_bitmap(true);
    let win = builder.build().map_err(|e| format!("创建挂件窗口失败: {e}"))?;
    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.set_size(PhysicalSize::new(w, h));
    if settings.widget_window.is_none() {
        let ws = WindowState {
            x,
            y,
            w,
            h,
            monitor: monitor_name,
            scale,
        };
        if let Some(state) = app.try_state::<AppState>() {
            if let Ok(mut store) = state.store.lock() {
                let _ = store.set_widget_window_state(ws);
            }
        }
    }
    Ok(())
}

pub fn show_widget(app: &AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(WIDGET_LABEL) {
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        return Ok(());
    }
    let settings = app
        .try_state::<AppState>()
        .and_then(|s| s.store.lock().ok().map(|s| s.settings.clone()))
        .unwrap_or_default();
    create_widget_window(app, &settings)
}

pub fn toggle_widget(app: &AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window(WIDGET_LABEL) {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
            return Ok(false);
        }
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        return Ok(true);
    }
    show_widget(app)?;
    Ok(true)
}

pub fn hide_widget(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(WIDGET_LABEL) {
        let _ = win.hide();
    }
}

/// 切换模式时按推荐高度调整挂件窗口高度，保持宽度与位置，并写回设置。
pub fn apply_mode_height(app: &AppHandle, mode: &str, settings: &Settings) {
    let Some(win) = app.get_webview_window(WIDGET_LABEL) else {
        return;
    };
    let Ok(pos) = win.outer_position() else {
        return;
    };
    let Ok(size) = win.inner_size() else {
        return;
    };
    let mon = win.current_monitor().ok().flatten();
    let scale = mon.as_ref().map(|m| m.scale_factor()).unwrap_or(1.0);
    let new_h = (mode_height(mode, settings) * scale).round() as u32;
    let mut y = pos.y;
    if let Some(m) = &mon {
        let (mx, my, mw, mh) = work_area_of(m);
        let _ = mx;
        let _ = mw;
        let max_y = my + (mh as i32 - new_h as i32).max(0);
        y = y.clamp(my, max_y.max(my));
    }
    let _ = win.set_position(PhysicalPosition::new(pos.x, y));
    let _ = win.set_size(PhysicalSize::new(size.width, new_h));
    let ws = WindowState {
        x: pos.x,
        y,
        w: size.width,
        h: new_h,
        monitor: mon.as_ref().and_then(|m| m.name().cloned()).unwrap_or_default(),
        scale,
    };
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut store) = state.store.lock() {
            let _ = store.set_widget_window_state(ws);
        }
    }
}

pub fn create_settings_window(app: &AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(SETTINGS_LABEL) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(());
    }
    let win = WebviewWindowBuilder::new(app, SETTINGS_LABEL, WebviewUrl::App("index.html".into()))
        .title("桌面时钟 · 设置")
        .inner_size(820.0, 640.0)
        .min_inner_size(720.0, 560.0)
        .resizable(true)
        .center()
        .build()
        .map_err(|e| format!("创建设置窗口失败: {e}"))?;
    let _ = win.set_focus();
    Ok(())
}
