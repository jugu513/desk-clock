use serde::{Deserialize, Serialize};

pub const DEFAULT_OPACITY: f64 = 0.95;
pub const DEFAULT_FONT_SIZE: u32 = 48;
pub const MIN_FONT_SIZE: u32 = 20;
pub const MAX_FONT_SIZE: u32 = 140;
pub const WIDGET_MODES: [&str; 3] = ["clock", "timer", "pomodoro"];
pub const WIDGET_STYLES: [&str; 3] = ["card", "plain", "minimal"];
pub const WIDGET_COLORS: [&str; 7] = ["paper", "cream", "amber", "rose", "mist", "mint", "dark"];

fn default_version() -> u32 {
    1
}
fn default_true() -> bool {
    true
}
fn default_theme() -> String {
    "system".into()
}
fn default_style() -> String {
    "card".into()
}
fn default_widget_color() -> String {
    "paper".into()
}
fn default_opacity() -> f64 {
    DEFAULT_OPACITY
}
fn default_font_size() -> u32 {
    DEFAULT_FONT_SIZE
}
fn default_time_format() -> String {
    "24".into()
}
fn default_hotkey_toggle() -> String {
    "Ctrl+Alt+T".into()
}
fn default_hotkey_pomodoro() -> String {
    "Ctrl+Alt+P".into()
}
fn default_timer_min() -> u32 {
    5
}
fn default_work_min() -> u32 {
    25
}
fn default_break_min() -> u32 {
    5
}
fn default_rounds() -> u32 {
    4
}
fn default_backup_keep() -> u32 {
    10
}
fn default_mode() -> String {
    "clock".into()
}
fn default_scale() -> f64 {
    1.0
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WindowState {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
    #[serde(default)]
    pub monitor: String,
    #[serde(default = "default_scale")]
    pub scale: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Settings {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_style")]
    pub widget_style: String,
    #[serde(default = "default_widget_color")]
    pub widget_color: String,
    #[serde(default = "default_opacity")]
    pub opacity: f64,
    #[serde(default = "default_font_size")]
    pub font_size: u32,
    #[serde(default = "default_time_format")]
    pub time_format: String,
    #[serde(default = "default_true")]
    pub show_seconds: bool,
    #[serde(default = "default_true")]
    pub show_date: bool,
    #[serde(default = "default_true")]
    pub show_weekday: bool,
    #[serde(default)]
    pub show_lunar: bool,
    #[serde(default = "default_true")]
    pub autostart: bool,
    #[serde(default = "default_hotkey_toggle")]
    pub hotkey_toggle: String,
    #[serde(default = "default_hotkey_pomodoro")]
    pub hotkey_pomodoro: String,
    #[serde(default)]
    pub timer_h: u32,
    #[serde(default = "default_timer_min")]
    pub timer_m: u32,
    #[serde(default)]
    pub timer_s: u32,
    #[serde(default = "default_work_min")]
    pub pomodoro_work_min: u32,
    #[serde(default = "default_break_min")]
    pub pomodoro_break_min: u32,
    #[serde(default = "default_rounds")]
    pub pomodoro_rounds: u32,
    #[serde(default = "default_true")]
    pub sound: bool,
    #[serde(default = "default_true")]
    pub notify: bool,
    #[serde(default)]
    pub data_dir: String,
    #[serde(default = "default_backup_keep")]
    pub backup_keep: u32,
    #[serde(default)]
    pub last_backup: Option<String>,
    #[serde(default)]
    pub widget_window: Option<WindowState>,
    #[serde(default = "default_mode")]
    pub mode: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: 1,
            theme: default_theme(),
            widget_style: default_style(),
            widget_color: default_widget_color(),
            opacity: DEFAULT_OPACITY,
            font_size: DEFAULT_FONT_SIZE,
            time_format: default_time_format(),
            show_seconds: true,
            show_date: true,
            show_weekday: true,
            show_lunar: false,
            autostart: true,
            hotkey_toggle: default_hotkey_toggle(),
            hotkey_pomodoro: default_hotkey_pomodoro(),
            timer_h: 0,
            timer_m: default_timer_min(),
            timer_s: 0,
            pomodoro_work_min: default_work_min(),
            pomodoro_break_min: default_break_min(),
            pomodoro_rounds: default_rounds(),
            sound: true,
            notify: true,
            data_dir: String::new(),
            backup_keep: default_backup_keep(),
            last_backup: None,
            widget_window: None,
            mode: default_mode(),
        }
    }
}

#[derive(Serialize, Clone, Debug)]
pub struct PathsInfo {
    pub root_dir: String,
    pub data_dir: String,
    pub backups_dir: String,
    pub logs_dir: String,
    pub program_dir: String,
    pub webview_dir: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct DataUsage {
    pub paths: PathsInfo,
    pub data_bytes: u64,
    pub settings_bytes: u64,
    pub backups_bytes: u64,
    pub backup_count: usize,
    pub webview_bytes: u64,
    pub program_bytes: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct TimerSnapshot {
    pub mode: String,
    pub timer_total_ms: u64,
    pub timer_remaining_ms: u64,
    pub timer_running: bool,
    pub timer_started: bool,
    pub pomo_work_ms: u64,
    pub pomo_break_ms: u64,
    pub pomo_rounds: u32,
    pub pomo_round: u32,
    pub pomo_phase: String,
    pub pomo_remaining_ms: u64,
    pub pomo_running: bool,
    pub pomo_started: bool,
    pub pomo_done: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Bootstrap {
    pub settings: Settings,
    pub timer: TimerSnapshot,
    pub paths: PathsInfo,
    pub version: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct ImportResult {
    pub imported: usize,
    pub skipped: usize,
}

pub fn valid_mode(m: &str) -> String {
    if WIDGET_MODES.contains(&m) {
        m.to_string()
    } else {
        "clock".to_string()
    }
}

pub fn valid_style(s: &str) -> String {
    if WIDGET_STYLES.contains(&s) {
        s.to_string()
    } else {
        "card".to_string()
    }
}

pub fn valid_widget_color(c: &str) -> String {
    if WIDGET_COLORS.contains(&c) {
        c.to_string()
    } else {
        "paper".to_string()
    }
}
