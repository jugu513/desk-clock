mod ai;
mod commands;
mod dsl;
mod install;
mod models;
mod paths;
mod state;
mod stats;
mod store;
mod timer;
mod tray;
mod windows;

use models::Settings;
use state::AppState;
use store::Store;
use tauri::{AppHandle, Manager};

pub fn register_hotkeys(app: &AppHandle, settings: &Settings) {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};
    let state = app.state::<AppState>();
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut errors = Vec::new();
    let items = [
        ("显示/隐藏挂件", &settings.hotkey_toggle),
        ("开始/暂停番茄钟", &settings.hotkey_pomodoro),
    ];
    for (name, raw) in items {
        match raw.parse::<Shortcut>() {
            Ok(sc) => {
                if let Err(e) = gs.register(sc) {
                    errors.push(format!("{name} {raw} 注册失败：{e}"));
                }
            }
            Err(e) => errors.push(format!("{name} {raw} 格式不对：{e}")),
        }
    }
    if let Ok(mut slot) = state.hotkey_errors.lock() {
        *slot = errors;
    };
}

fn handle_shortcut(app: &AppHandle, shortcut: &tauri_plugin_global_shortcut::Shortcut) {
    let settings = {
        let state = app.state::<AppState>();
        state
            .store
            .lock()
            .map(|s| s.settings.clone())
            .unwrap_or_default()
    };
    let matches = |raw: &str| {
        raw.parse::<tauri_plugin_global_shortcut::Shortcut>()
            .map(|x| &x == shortcut)
            .unwrap_or(false)
    };
    if matches(&settings.hotkey_toggle) {
        let _ = commands::toggle_widget_internal(app);
    } else if matches(&settings.hotkey_pomodoro) {
        let _ = commands::pomodoro_toggle_internal(app);
    }
}

pub fn run() {
    #[cfg(windows)]
    {
        if install::maybe_relocate() {
            return;
        }
    }

    let store = Store::load();
    let autostart = store.settings.autostart;
    let state = AppState::new(store);

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = windows::show_widget(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        handle_shortcut(app, shortcut);
                    }
                })
                .build(),
        )
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::get_settings,
            commands::save_settings,
            commands::get_hotkey_errors,
            commands::get_timer_state,
            commands::get_stats,
            commands::clear_stats,
            commands::record_manual,
            commands::set_pomo_task,
            commands::read_sound_file,
            commands::set_mode,
            commands::timer_set,
            commands::timer_start,
            commands::timer_pause,
            commands::timer_toggle,
            commands::timer_reset,
            commands::pomodoro_start,
            commands::pomodoro_pause,
            commands::pomodoro_toggle,
            commands::pomodoro_reset,
            commands::pomodoro_skip,
            commands::set_widget_window_state,
            commands::toggle_widget,
            commands::show_widget,
            commands::hide_widget,
            commands::open_settings,
            commands::window_ready,
            commands::set_data_dir,
            commands::data_usage,
            commands::backup_now,
            commands::clear_backups,
            commands::clear_webview_cache,
            commands::open_folder,
            commands::export_all,
            commands::import_path,
            commands::open_url,
            commands::ai_plan_clock,
            commands::ai_apply_clock,
            commands::ai_history_list,
            commands::ai_history_undo,
            commands::quit_app,
            commands::uninstall_app,
        ])
        .setup(move |app| {
            let handle = app.handle().clone();

            if let Err(e) = install::ensure_shortcuts(autostart) {
                install::log_startup(&format!("创建快捷方式失败: {e}"));
            }
            if let Err(e) = tray::setup_tray(&handle) {
                install::log_startup(&format!("创建托盘失败: {e}"));
            }
            let settings = {
                let state = handle.state::<AppState>();
                state
                    .store
                    .lock()
                    .map(|s| s.settings.clone())
                    .unwrap_or_default()
            };
            register_hotkeys(&handle, &settings);
            if let Err(e) = windows::create_widget_window(&handle, &settings) {
                install::log_startup(&format!("创建挂件窗口失败: {e}"));
            }

            commands::spawn_timer_thread(handle.clone());

            let backup_handle = handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(6));
                let state = backup_handle.state::<AppState>();
                let due = state.store.lock().map(|s| s.backup_due()).unwrap_or(false);
                if due {
                    let ok = state
                        .store
                        .lock()
                        .map(|mut s| s.create_backup().is_ok())
                        .unwrap_or(false);
                    if ok {
                        use tauri::Emitter;
                        let _ = backup_handle.emit("data-changed", ());
                    }
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == windows::WIDGET_LABEL {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
