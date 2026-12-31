use crate::install;
use crate::models::*;
use crate::paths;
use crate::state::AppState;
use crate::stats::Stats;
use crate::store::Store;
use crate::timer::{self, TimerEvent};
use crate::windows;
use chrono::Timelike;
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
    let now = chrono::Local::now();
    let quiet = is_quiet_at(now.hour() * 60 + now.minute(), &settings.quiet_start, &settings.quiet_end);

    // 完成一个工作阶段记一次统计
    if let TimerEvent::WorkDone { .. } = ev {
        if let Some(state) = app.try_state::<AppState>() {
            let minutes = state
                .timer
                .lock()
                .map(|e| ((e.pomo_work_ms + 30_000) / 60_000).max(1) as u32)
                .unwrap_or(1);
            let date = now.format("%Y-%m-%d").to_string();
            let saved = state
                .store
                .lock()
                .ok()
                .and_then(|mut store| store.record_work(&date, minutes).ok());
            if let Some(stats) = saved {
                let _ = app.emit("stats-changed", &stats);
            }
        }
    }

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
    // quiet = 当前在勿扰时段，前端据此只闪卡片不响铃
    let _ = app.emit(
        "timer-event",
        serde_json::json!({ "kind": ev.kind(), "quiet": quiet }),
    );
}

pub fn spawn_timer_thread(app: AppHandle) {
    std::thread::spawn(move || {
        // 启动恢复时已到点的计时 / 番茄：先补发通知与统计
        let pending: Vec<TimerEvent> = app
            .try_state::<AppState>()
            .and_then(|s| s.pending_events.lock().ok().map(|mut v| std::mem::take(&mut *v)))
            .unwrap_or_default();
        for ev in pending {
            notify_event(&app, &ev);
        }
        loop {
            std::thread::sleep(Duration::from_millis(200));
            let Some(state) = app.try_state::<AppState>() else {
                continue;
            };
            let (events, snap, session) = {
                let Ok(mut eng) = state.timer.lock() else {
                    continue;
                };
                let now = timer::now_ms();
                let events = eng.tick(now);
                (events, eng.snapshot(now), eng.session())
            };
            // 会话状态有变化就写 session.json，断点续计
            let session_changed = {
                let Ok(mut last) = state.last_session.lock() else {
                    continue;
                };
                if last.as_ref() != Some(&session) {
                    *last = Some(session.clone());
                    true
                } else {
                    false
                }
            };
            if session_changed {
                if let Ok(store) = state.store.lock() {
                    let _ = store.save_session(&session);
                }
            }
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
        }
    });
}

#[tauri::command]
pub fn bootstrap(state: State<'_, AppState>) -> Result<Bootstrap, String> {
    let (settings, paths, stats) = {
        let store = lock_store(&state)?;
        (store.settings.clone(), store.paths_info(), store.load_stats())
    };
    let snap = {
        let eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
        eng.snapshot(timer::now_ms())
    };
    Ok(Bootstrap {
        settings,
        timer: snap,
        stats,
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
    if old.mode != saved.mode || old.world_clocks != saved.world_clocks || old.countdown != saved.countdown {
        windows::apply_mode_height(&app, &saved.mode, &saved);
    }
    let _ = app.emit("settings-changed", &saved);
    push_timer_state(&app, &state);
    Ok(saved)
}

#[tauri::command]
pub fn get_stats(state: State<'_, AppState>) -> Result<Stats, String> {
    let store = lock_store(&state)?;
    Ok(store.load_stats())
}

#[tauri::command]
pub fn clear_stats(app: AppHandle, state: State<'_, AppState>) -> Result<Stats, String> {
    {
        let mut store = lock_store(&state)?;
        store.clear_stats()?;
    }
    let stats = Stats::default();
    let _ = app.emit("stats-changed", &stats);
    Ok(stats)
}

#[tauri::command]
pub fn set_pomo_task(app: AppHandle, state: State<'_, AppState>, task: String) -> Result<Settings, String> {
    let saved = {
        let mut store = lock_store(&state)?;
        store.set_pomo_task(&task)?
    };
    if let Ok(mut eng) = state.timer.lock() {
        eng.set_pomo_task(&saved.pomo_task);
    }
    let _ = app.emit("settings-changed", &saved);
    push_timer_state(&app, &state);
    Ok(saved)
}

const MAX_SOUND_BYTES: u64 = 5 * 1024 * 1024;

fn sound_mime(ext: &str) -> Option<&'static str> {
    match ext.to_ascii_lowercase().as_str() {
        "mp3" => Some("audio/mpeg"),
        "wav" => Some("audio/wav"),
        "ogg" | "oga" => Some("audio/ogg"),
        "m4a" => Some("audio/mp4"),
        "aac" => Some("audio/aac"),
        "flac" => Some("audio/flac"),
        "webm" => Some("audio/webm"),
        _ => None,
    }
}

fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

/// 把自定义提示音文件读成 base64 data URL，前端用 WebAudio 解码播放
#[tauri::command]
pub fn read_sound_file(path: String) -> Result<String, String> {
    let p = Path::new(path.trim());
    if p.as_os_str().is_empty() {
        return Err("没有选择音频文件".into());
    }
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("");
    let Some(mime) = sound_mime(ext) else {
        return Err("只支持 mp3 / wav / ogg / m4a / aac / flac 音频".into());
    };
    let meta = std::fs::metadata(p).map_err(|_| "找不到音频文件".to_string())?;
    if !meta.is_file() {
        return Err("不是音频文件".into());
    }
    if meta.len() > MAX_SOUND_BYTES {
        return Err("音频文件超过 5 MB".into());
    }
    let bytes = std::fs::read(p).map_err(|e| format!("读取音频失败: {e}"))?;
    Ok(format!("data:{mime};base64,{}", base64_encode(&bytes)))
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
    let settings = {
        let state = app.state::<AppState>();
        let saved = {
            let mut store = state.store.lock().map_err(|_| "数据被占用".to_string())?;
            store.set_mode(&mode)?
        };
        {
            let mut eng = state.timer.lock().map_err(|_| "计时器被占用".to_string())?;
            eng.set_mode(&mode);
        }
        saved
    };
    windows::apply_mode_height(app, &mode, &settings);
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
    // 退出前把当前会话落盘
    if let Ok(eng) = state.timer.lock() {
        let session = eng.session();
        if let Ok(store) = state.store.lock() {
            let _ = store.save_session(&session);
        }
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_encode_matches_known_values() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"foob"), "Zm9vYg==");
        assert_eq!(base64_encode(b"fooba"), "Zm9vYmE=");
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
        assert_eq!(base64_encode(&[0, 255, 128]), "AP+A");
    }

    #[test]
    fn sound_mime_and_read_errors() {
        assert_eq!(sound_mime("MP3"), Some("audio/mpeg"));
        assert_eq!(sound_mime("wav"), Some("audio/wav"));
        assert_eq!(sound_mime("txt"), None);
        assert!(read_sound_file("".into()).is_err());
        assert!(read_sound_file("C:\\nope\\x.txt".into()).is_err());
        assert!(read_sound_file("C:\\nope\\x.mp3".into()).is_err());

        let dir = tempfile::tempdir().unwrap();
        let wav = dir.path().join("bell.wav");
        std::fs::write(&wav, b"RIFF").unwrap();
        let url = read_sound_file(wav.to_string_lossy().to_string()).unwrap();
        assert_eq!(url, "data:audio/wav;base64,UklGRg==");
    }
}
