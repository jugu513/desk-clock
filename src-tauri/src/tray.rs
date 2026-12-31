use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::AppHandle;

const ICON: &[u8] = include_bytes!("../icons/icon.png");

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = build_menu(app)?;
    TrayIconBuilder::with_id("main")
        .icon(tauri::image::Image::from_bytes(ICON)?)
        .tooltip("桌面时钟")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            handle_menu(app, event.id().as_ref());
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            }
            | TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                let _ = crate::commands::toggle_widget_internal(app);
            }
        })
        .build(app)?;
    Ok(())
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let toggle = MenuItem::with_id(app, "toggle", "显示 / 隐藏挂件", true, None::<&str>)?;
    let mode_clock = MenuItem::with_id(app, "mode:clock", "时钟", true, None::<&str>)?;
    let mode_timer = MenuItem::with_id(app, "mode:timer", "计时器", true, None::<&str>)?;
    let mode_pomodoro = MenuItem::with_id(app, "mode:pomodoro", "番茄钟", true, None::<&str>)?;
    let mode_menu = Submenu::with_items(
        app,
        "切换模式",
        true,
        &[&mode_clock, &mode_timer, &mode_pomodoro],
    )?;
    let toggle_run = MenuItem::with_id(app, "toggle_run", "开始 / 暂停", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "设置", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;

    Menu::with_items(
        app,
        &[&toggle, &mode_menu, &toggle_run, &settings, &sep, &quit],
    )
}

fn handle_menu(app: &AppHandle, id: &str) {
    match id {
        "toggle" => {
            let _ = crate::commands::toggle_widget_internal(app);
        }
        "toggle_run" => {
            let _ = crate::commands::toggle_run_internal(app);
        }
        "settings" => {
            let _ = crate::windows::create_settings_window(app);
        }
        "quit" => {
            crate::commands::quit_internal(app);
        }
        other => {
            if let Some(mode) = other.strip_prefix("mode:") {
                let _ = crate::commands::set_mode_internal(app, mode);
            }
        }
    }
}
