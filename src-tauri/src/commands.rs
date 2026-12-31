use crate::install;
use crate::models::*;
use crate::paths;
use crate::state::AppState;
use crate::store::Store;
use crate::timer::{self, TimerEvent};
use crate::windows;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

fn lock_store<'a>(state: &'a State<'_, AppState>) -> Result<std::sync::MutexGuard<'a, Store>, String> {
    state.store.lock().map_err(|_| "数据被占用，请重试".to_string())
}

pub fn push_timer_state(app: &AppHandle, state: &AppState) {
    let snap = {
        let Ok(eng) = state.timer.lock() else {
            return;
        };
        eng.snapshot(timer::now_ms())
    };
    if let Ok(mut last) = state.last_timer_emit.lock() {
        *last = Some(snap.clone());
    }
    let _ = app.emit("timer-state", &snap);
}

fn notify_event(app: &AppHandle, ev: &TimerEvent) {
    let settings = app
        .try_state::<AppState>()
        .and_then(|s| s.store.lock().ok().map(|s| s.settings.clone()))
        .unwrap_or_default();
    if settings.notify {
        let (title, body) = match ev {
            TimerEvent::TimerDone => ("计时器 · 时间到".to_string(), "设定的时间到了。".to_string()),
            TimerEvent::WorkDone { round } => (
                "番茄钟 · 休息一下".to_string(),
                format!("第 {round} 轮工作结束，休息 {} 分钟。", settings.pomodoro_break_min),
            ),
            TimerEvent::BreakDone { round } => (
                "番茄钟 · 继续工作".to_string(),
                format!("休息结束，开始第 {round} 轮工作。"),
            ),
            TimerEvent::PomodoroDone => (
                "番茄钟 · 完成".to_string(),
                format!("{} 轮全部完成，休息一下。", settings.pomodoro_rounds),
            ),
        };
        let _ = app.notification().builder().title(title).body(body).show();
    }
    let _ = app.emit("timer-event", serde_json::json!({ "kind": ev.kind() }));
}

pub fn spawn_timer_thread(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(200));
        let Some(state) = app.try_state::<AppState>() else {
            continue;
        };
        let (events, snap) = {
            let Ok(mut eng) = state.timer.lock() else {
                continue;
            };
            let now = timer::now_ms();
            let events = eng.tick(now);
            (events, eng.snapshot(now))
        };
        let changed = {
            let Ok(mut last) = state.last_timer_emit.lock() else {
                continue;
            };
            if last.as_ref() != Some(&snap) {
                *last = Some(snap.clone());
                true
            } else {
                false
            }
        };
        if changed {
            let _ = app.emit("timer-state", &snap);
        }
        for ev in events {
            notify_event(&app, &ev);
        }
    });
}

#[tauri::command]
pub fn bootstrap(state: State<'_, AppState>) -> Result<Bootstrap, String> {
    let (settings, paths) = {
        let store = lock_store(&state)?;
        (store.settings.clone(), store.paths_info())
    };
    let snap = {
        let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
        eng.snapshot(timer::now_ms())
    };
    Ok(Bootstrap {
        settings,
        timer: snap,
        paths,
        version: env!("CARGO_PKG_VERSION").to_string(),
    })
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    let store = lock_store(&state)?;
    Ok(store.settings.clone())
}

#[tauri::command]
pub fn save_settings(app: AppHandle, state: State<'_, AppState>, settings: Settings) -> Result<Settings, String> {
    let (saved, old) = {
        let mut store = lock_store(&state)?;
        let old = store.settings.clone();
        let saved = store.update_settings(settings)?;
        (saved, old)
    };
    {
        if let Ok(mut eng) = state.timer.lock() {
            eng.apply_settings(&saved);
        }
    }
    if old.autostart != saved.autostart {
        let target = install::shortcut_target();
        if let Err(e) = install::refresh_startup_shortcut(saved.autostart, &target) {
            install::log_startup(&format!("更新启动快捷方式失败: {e}"));
        }
    }
    if old.hotkey_toggle != saved.hotkey_toggle || old.hotkey_pomodoro != saved.hotkey_pomodoro {
        crate::register_hotkeys(&app, &saved);
    }
    let _ = app.emit("settings-changed", &saved);
    push_timer_state(&app, &state);
    Ok(saved)
}

#[tauri::command]
pub fn get_hotkey_errors(state: State<'_, AppState>) -> Vec<String> {
    state.hotkey_errors.lock().map(|v| v.clone()).unwrap_or_default()
}

#[tauri::command]
pub fn get_timer_state(state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
    Ok(eng.snapshot(timer::now_ms()))
}

pub fn set_mode_internal(app: &AppHandle, mode: &str) -> Result<TimerSnapshot, String> {
    let mode = valid_mode(mode);
    {
        let state = app.state::<AppState>();
        {
            let mut store = state.store.lock().map_err(|_| "数据被占用".to_string())?;
            store.set_mode(&mode)?;
        }
        {
            let mut eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
            eng.set_mode(&mode);
        }
    }
    windows::apply_mode_height(app, &mode);
    let state = app.state::<AppState>();
    push_timer_state(app, &state);
    let snap = {
        let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
        eng.snapshot(timer::now_ms())
    };
    Ok(snap)
}

#[tauri::command]
pub fn set_mode(app: AppHandle, mode: String) -> Result<TimerSnapshot, String> {
    set_mode_internal(&app, &mode)
}

#[tauri::command]
pub fn timer_set(app: AppHandle, state: State<'_, AppState>, h: u32, m: u32, s: u32) -> Result<TimerSnapshot, String> {
    {
        let mut eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
        eng.timer_set(h, m, s)?;
    }
    let saved = {
        let mut store = lock_store(&state)?;
        store.set_timer_defaults(h, m, s)?
    };
    let _ = app.emit("settings-changed", &saved);
    push_timer_state(&app, &state);
    get_timer_state(state)
}

#[tauri::command]
pub fn timer_start(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    if let Ok(mut eng) = state.timer.lock() {
        eng.timer_start(timer::now_ms());
    }
    push_timer_state(&app, &state);
    get_timer_state(state)
}

#[tauri::command]
pub fn timer_pause(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    if let Ok(mut eng) = state.timer.lock() {
        eng.timer_pause(timer::now_ms());
    }
    push_timer_state(&app, &state);
    get_timer_state(state)
}

#[tauri::command]
pub fn timer_toggle(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    if let Ok(mut eng) = state.timer.lock() {
        eng.timer_toggle(timer::now_ms());
    }
    push_timer_state(&app, &state);
    get_timer_state(state)
}

#[tauri::command]
pub fn timer_reset(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    if let Ok(mut eng) = state.timer.lock() {
        eng.timer_reset();
    }
    push_timer_state(&app, &state);
    get_timer_state(state)
}

#[tauri::command]
pub fn pomodoro_start(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    if let Ok(mut eng) = state.timer.lock() {
        eng.pomodoro_start(timer::now_ms());
    }
    push_timer_state(&app, &state);
    get_timer_state(state)
}

#[tauri::command]
pub fn pomodoro_pause(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    if let Ok(mut eng) = state.timer.lock() {
        eng.pomodoro_pause(timer::now_ms());
    }
    push_timer_state(&app, &state);
    get_timer_state(state)
}

#[tauri::command]
pub fn pomodoro_toggle(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    if let Ok(mut eng) = state.timer.lock() {
        eng.pomodoro_toggle(timer::now_ms());
    }
    push_timer_state(&app, &state);
    get_timer_state(state)
}

#[tauri::command]
pub fn pomodoro_reset(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    if let Ok(mut eng) = state.timer.lock() {
        eng.pomodoro_reset();
    }
    push_timer_state(&app, &state);
    get_timer_state(state)
}

#[tauri::command]
pub fn pomodoro_skip(app: AppHandle, state: State<'_, AppState>) -> Result<TimerSnapshot, String> {
    if let Ok(mut eng) = state.timer.lock() {
        eng.pomodoro_skip(timer::now_ms());
    }
    push_timer_state(&app, &state);
    get_timer_state(state)
}

/// 托盘 / 热键的「开始 / 暂停」：计时器、番茄钟分别切换；时钟模式下切到番茄钟并开始。
pub fn toggle_run_internal(app: &AppHandle) -> Result<TimerSnapshot, String> {
    let mode = {
        let state = app.state::<AppState>();
        let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
        eng.mode.clone()
    };
    match mode.as_str() {
        "timer" => {
            let state = app.state::<AppState>();
            if let Ok(mut eng) = state.timer.lock() {
                eng.timer_toggle(timer::now_ms());
            }
            push_timer_state(app, &state);
            let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
            Ok(eng.snapshot(timer::now_ms()))
        }
        "pomodoro" => {
            let state = app.state::<AppState>();
            if let Ok(mut eng) = state.timer.lock() {
                eng.pomodoro_toggle(timer::now_ms());
            }
            push_timer_state(app, &state);
            let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
            Ok(eng.snapshot(timer::now_ms()))
        }
        _ => {
            set_mode_internal(app, "pomodoro")?;
            let state = app.state::<AppState>();
            if let Ok(mut eng) = state.timer.lock() {
                eng.pomodoro_start(timer::now_ms());
            }
            push_timer_state(app, &state);
            let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
            Ok(eng.snapshot(timer::now_ms()))
        }
    }
}

/// 热键：开始 / 暂停番茄钟。不在番茄钟模式时先切过去再开始。
pub fn pomodoro_toggle_internal(app: &AppHandle) -> Result<TimerSnapshot, String> {
    let mode = {
        let state = app.state::<AppState>();
        let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
        eng.mode.clone()
    };
    if mode != "pomodoro" {
        set_mode_internal(app, "pomodoro")?;
    }
    let state = app.state::<AppState>();
    if let Ok(mut eng) = state.timer.lock() {
        eng.pomodoro_toggle(timer::now_ms());
    }
    push_timer_state(app, &state);
    let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
    Ok(eng.snapshot(timer::now_ms()))
}

#[tauri::command]
pub fn set_widget_window_state(state: State<'_, AppState>, win_state: WindowState) -> Result<(), String> {
    let mut store = lock_store(&state)?;
    store.set_widget_window_state(win_state)
}

pub fn toggle_widget_internal(app: &AppHandle) -> Result<bool, String> {
    windows::toggle_widget(app)
}

#[tauri::command]
pub fn toggle_widget(app: AppHandle) -> Result<bool, String> {
    toggle_widget_internal(&app)
}

#[tauri::command]
pub fn show_widget(app: AppHandle) -> Result<(), String> {
    windows::show_widget(&app)
}

#[tauri::command]
pub fn hide_widget(app: AppHandle) -> Result<(), String> {
    windows::hide_widget(&app);
    Ok(())
}

#[tauri::command]
pub fn open_settings(app: AppHandle) -> Result<(), String> {
    windows::create_settings_window(&app)
}

#[tauri::command]
pub fn window_ready(app: AppHandle, label: String) {
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.show();
        if label == windows::WIDGET_LABEL {
            let _ = win.set_always_on_top(true);
        }
    }
}

#[tauri::command]
pub fn set_data_dir(app: AppHandle, state: State<'_, AppState>, dir: String) -> Result<Settings, String> {
    let saved = {
        let mut store = lock_store(&state)?;
        store.set_data_dir(&dir)?
    };
    let _ = app.emit("settings-changed", &saved);
    let _ = app.emit("data-changed", ());
    Ok(saved)
}

#[tauri::command]
pub fn data_usage(state: State<'_, AppState>) -> Result<DataUsage, String> {
    let store = lock_store(&state)?;
    Ok(store.data_usage())
}

#[tauri::command]
pub fn backup_now(app: AppHandle, state: State<'_, AppState>) -> Result<String, String> {
    let path = {
        let mut store = lock_store(&state)?;
        store.create_backup()?
    };
    let _ = app.emit("data-changed", ());
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn clear_backups(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    {
        let mut store = lock_store(&state)?;
        store.clear_backups()?;
    }
    let _ = app.emit("data-changed", ());
    Ok(())
}

#[tauri::command]
pub fn clear_webview_cache(state: State<'_, AppState>) -> Result<u64, String> {
    let _ = state;
    let root = paths::webview_dir();
    let mut freed = 0u64;
    fn walk(dir: &Path, depth: usize, freed: &mut u64) {
        if depth > 5 {
            return;
        }
        let Ok(rd) = std::fs::read_dir(dir) else {
            return;
        };
        for entry in rd.flatten() {
            let p = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if p.is_dir() {
                if matches!(name.as_str(), "Cache" | "Code Cache" | "GPUCache" | "CacheStorage" | "ShaderCache") {
                    *freed += crate::store::dir_size(&p);
                    let _ = std::fs::remove_dir_all(&p);
                } else {
                    walk(&p, depth + 1, freed);
                }
            }
        }
    }
    walk(&root, 0, &mut freed);
    Ok(freed)
}

#[tauri::command]
pub fn open_folder(app: AppHandle, state: State<'_, AppState>, kind: String) -> Result<(), String> {
    let store = lock_store(&state)?;
    let path = match kind.as_str() {
        "data" => store.data_dir.clone(),
        "backups" => store.backups_dir(),
        "logs" => store.logs_dir(),
        "webview" => paths::webview_dir(),
        "program" => paths::program_dir(),
        "documents" => paths::documents_dir(),
        _ => store.data_dir.clone(),
    };
    drop(store);
    std::fs::create_dir_all(&path).ok();
    app.opener()
        .open_path(path.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("打开文件夹失败: {e}"))
}

fn export_path() -> PathBuf {
    let ts = chrono::Local::now().format("%Y%m%d-%H%M%S");
    paths::documents_dir().join(format!("桌面时钟-导出-{ts}.zip"))
}

#[tauri::command]
pub fn export_all(state: State<'_, AppState>) -> Result<String, String> {
    let store = lock_store(&state)?;
    let dest = export_path();
    let path = store.export_zip(&dest)?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn import_path(app: AppHandle, state: State<'_, AppState>, path: String) -> Result<ImportResult, String> {
    let (result, saved) = {
        let mut store = lock_store(&state)?;
        let result = store.import_path(Path::new(&path))?;
        (result, store.settings.clone())
    };
    if let Ok(mut eng) = state.timer.lock() {
        eng.apply_settings(&saved);
    }
    let _ = app.emit("settings-changed", &saved);
    let _ = app.emit("data-changed", ());
    push_timer_state(&app, &state);
    Ok(result)
}

#[tauri::command]
pub fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    let u = url.trim();
    if !(u.starts_with("https://") || u.starts_with("http://")) {
        return Err("只支持打开 http/https 链接".into());
    }
    app.opener()
        .open_url(u.to_string(), None::<&str>)
        .map_err(|e| format!("打开链接失败: {e}"))
}

pub fn quit_internal(app: &AppHandle) {
    let state = app.state::<AppState>();
    state.quitting.store(true, Ordering::SeqCst);
    let _ = app.emit("flush-save", ());
    std::thread::sleep(Duration::from_millis(300));
    app.exit(0);
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    quit_internal(&app);
}

#[tauri::command]
pub fn uninstall_app(app: AppHandle, state: State<'_, AppState>, delete_data: bool) -> Result<(), String> {
    let data_dir = {
        let store = lock_store(&state)?;
        store.data_dir.clone()
    };
    install::uninstall(delete_data, &data_dir)?;
    state.quitting.store(true, Ordering::SeqCst);
    app.exit(0);
    Ok(())
}
