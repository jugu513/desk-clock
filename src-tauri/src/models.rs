use crate::stats::Stats;
use serde::{Deserialize, Serialize};

pub const DEFAULT_OPACITY: f64 = 0.95;
pub const DEFAULT_FONT_SIZE: u32 = 48;
pub const MIN_FONT_SIZE: u32 = 20;
pub const MAX_FONT_SIZE: u32 = 140;
pub const DEFAULT_VOLUME: u32 = 70;
pub const MAX_WORLD_CLOCKS: usize = 8;
pub const MAX_POMO_TASK_CHARS: usize = 40;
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
fn default_ai_mode() -> String {
    "standard".into()
}
fn default_scale() -> f64 {
    1.0
}

/// 智能增强设置：默认用内置免费模型（讯飞星火 lite），接口地址 / 模型 / 密钥留空就用内置。
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AiSettings {
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default = "default_ai_mode")]
    pub mode: String,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub api_key: String,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            mode: default_ai_mode(),
            base_url: String::new(),
            model: String::new(),
            api_key: String::new(),
        }
    }
}

/// 智能增强生成的计划：模式、DSL、复核说明、是否授权、实际调用轮数、判定类别
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AiPlan {
    #[serde(default)]
    pub mode: String,
    #[serde(default)]
    pub plan: String,
    #[serde(default)]
    pub review: String,
    #[serde(default)]
    pub authorized: bool,
    #[serde(default)]
    pub rounds: u32,
    #[serde(default)]
    pub choice: String,
}

/// 智能增强确认执行后的结果消息与操作记录 id
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AiApplyResult {
    #[serde(default)]
    pub messages: Vec<String>,
    #[serde(default)]
    pub history_id: String,
}

/// 智能增强操作留痕：每次确认执行写一条，支持按 undo_data 撤回
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct AiHistoryEntry {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub at: String,
    #[serde(default)]
    pub instruction: String,
    #[serde(default)]
    pub mode: String,
    #[serde(default)]
    pub plan: String,
    #[serde(default)]
    pub review: String,
    #[serde(default)]
    pub authorized: bool,
    #[serde(default)]
    pub rounds: u32,
    #[serde(default)]
    pub choice: String,
    #[serde(default)]
    pub messages: Vec<String>,
    #[serde(default)]
    pub undoable: bool,
    #[serde(default)]
    pub undone: bool,
    #[serde(default)]
    pub undo_note: String,
    #[serde(default)]
    pub undo_data: String,
}
fn default_volume() -> u32 {
    DEFAULT_VOLUME
}
fn default_quiet_start() -> String {
    "22:00".into()
}
fn default_quiet_end() -> String {
    "08:00".into()
}
fn default_bg_noise() -> String {
    "none".into()
}
fn default_bg_noise_volume() -> u32 {
    50
}
fn default_long_break_min() -> u32 {
    15
}
fn default_long_interval() -> u32 {
    4
}

/// 世界时钟一项：显示名 + IANA 时区（如 Asia/Tokyo）
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct WorldClock {
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub tz: String,
}

/// 今日任务：预计番茄数与已完成数
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct PomoTask {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub est: u32,
    #[serde(default)]
    pub done: u32,
    #[serde(default)]
    pub completed: bool,
}

/// 专注模板里的一条任务
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct PomoTemplateItem {
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub est: u32,
}

/// 专注模板：一组任务与预计番茄数，可一键套用到今日任务
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct PomoTemplate {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub items: Vec<PomoTemplateItem>,
}

/// 倒数日：距目标日期还有多少天
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Countdown {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub date: String,
    /// 每年重复（只取月日，下一次到期日自动顺延）
    #[serde(default)]
    pub yearly: bool,
}

impl Default for Countdown {
    fn default() -> Self {
        Self {
            enabled: false,
            label: String::new(),
            date: String::new(),
            yearly: false,
        }
    }
}

/// 至少有一条可用的倒数日（新列表或旧单条字段）
pub fn active_countdowns(s: &Settings) -> Vec<Countdown> {
    let mut out: Vec<Countdown> = s
        .countdowns
        .iter()
        .filter(|c| c.enabled && !c.date.trim().is_empty())
        .cloned()
        .collect();
    if out.is_empty() && s.countdown.enabled && !s.countdown.date.trim().is_empty() {
        out.push(s.countdown.clone());
    }
    out
}

impl Settings {
    pub fn show_any_countdown(&self) -> bool {
        !active_countdowns(self).is_empty()
    }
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
    #[serde(default)]
    pub pomo_task: String,
    #[serde(default = "default_long_break_min")]
    pub pomodoro_long_break_min: u32,
    #[serde(default = "default_long_interval")]
    pub pomodoro_long_interval: u32,
    #[serde(default = "default_true")]
    pub pomodoro_auto_next: bool,
    #[serde(default = "default_true")]
    pub pomodoro_warn: bool,
    #[serde(default = "default_true")]
    pub breath_guide: bool,
    #[serde(default)]
    pub daily_goal_min: u32,
    #[serde(default)]
    pub timer_countup: bool,
    #[serde(default)]
    pub countdowns: Vec<Countdown>,
    #[serde(default = "default_true")]
    pub sound: bool,
    #[serde(default)]
    pub sound_file: String,
    #[serde(default = "default_volume")]
    pub volume: u32,
    #[serde(default = "default_quiet_start")]
    pub quiet_start: String,
    #[serde(default = "default_quiet_end")]
    pub quiet_end: String,
    #[serde(default = "default_true")]
    pub notify: bool,
    #[serde(default)]
    pub world_clocks: Vec<WorldClock>,
    #[serde(default)]
    pub countdown: Countdown,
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
    #[serde(default)]
    pub ai: AiSettings,
    #[serde(default = "default_bg_noise")]
    pub bg_noise: String,
    #[serde(default = "default_bg_noise_volume")]
    pub bg_noise_volume: u32,
    #[serde(default)]
    pub hourly_chime: bool,
    #[serde(default)]
    pub auto_quiet: bool,
    #[serde(default)]
    pub pomo_tasks: Vec<PomoTask>,
    #[serde(default)]
    pub pomo_templates: Vec<PomoTemplate>,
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
            pomo_task: String::new(),
            pomodoro_long_break_min: default_long_break_min(),
            pomodoro_long_interval: default_long_interval(),
            pomodoro_auto_next: true,
            pomodoro_warn: true,
            breath_guide: true,
            daily_goal_min: 0,
            timer_countup: false,
            countdowns: Vec::new(),
            sound: true,
            sound_file: String::new(),
            volume: DEFAULT_VOLUME,
            quiet_start: default_quiet_start(),
            quiet_end: default_quiet_end(),
            notify: true,
            world_clocks: Vec::new(),
            countdown: Countdown::default(),
            data_dir: String::new(),
            backup_keep: default_backup_keep(),
            last_backup: None,
            widget_window: None,
            mode: default_mode(),
            ai: AiSettings::default(),
            bg_noise: default_bg_noise(),
            bg_noise_volume: default_bg_noise_volume(),
            hourly_chime: false,
            auto_quiet: false,
            pomo_tasks: Vec::new(),
            pomo_templates: Vec::new(),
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
    pub timer_countup: bool,
    pub pomo_work_ms: u64,
    pub pomo_break_ms: u64,
    pub pomo_long_break_ms: u64,
    pub pomo_long_interval: u32,
    pub pomo_rounds: u32,
    pub pomo_round: u32,
    pub pomo_phase: String,
    pub pomo_long_break: bool,
    pub pomo_auto_next: bool,
    pub pomo_remaining_ms: u64,
    pub pomo_running: bool,
    pub pomo_started: bool,
    pub pomo_done: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Bootstrap {
    pub settings: Settings,
    pub timer: TimerSnapshot,
    pub stats: Stats,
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

/// "HH:MM" 转当天分钟数；格式不对返回 None
pub fn parse_hhmm(raw: &str) -> Option<u32> {
    let t = raw.trim();
    let (h, m) = t.split_once(':')?;
    if h.is_empty() || h.len() > 2 || m.len() != 2 {
        return None;
    }
    if !h.chars().all(|c| c.is_ascii_digit()) || !m.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let h: u32 = h.parse().ok()?;
    let m: u32 = m.parse().ok()?;
    if h >= 24 || m >= 60 {
        return None;
    }
    Some(h * 60 + m)
}

/// 规范成两位小时两位分钟；无效或留空返回空串（表示不启用）
pub fn normalize_hhmm(raw: &str) -> String {
    match parse_hhmm(raw) {
        Some(mins) => format!("{:02}:{:02}", mins / 60, mins % 60),
        None => String::new(),
    }
}

/// 勿扰时段判断。now_minutes 为当天分钟数（0..1440）。
/// 起点小于终点为当天区间，起点大于终点为跨午夜区间；任一为空或相等视为未开启。
pub fn is_quiet_at(now_minutes: u32, start: &str, end: &str) -> bool {
    let (Some(s), Some(e)) = (parse_hhmm(start), parse_hhmm(end)) else {
        return false;
    };
    if s == e {
        return false;
    }
    let now = now_minutes % 1440;
    if s < e {
        now >= s && now < e
    } else {
        now >= s || now < e
    }
}

/// 规范成 YYYY-MM-DD；不是有效日期返回空串
pub fn normalize_date(raw: &str) -> String {
    let t = raw.trim();
    let parts: Vec<&str> = t.split('-').collect();
    if parts.len() != 3 {
        return String::new();
    }
    if parts[0].len() != 4 || parts[1].is_empty() || parts[1].len() > 2 || parts[2].is_empty() || parts[2].len() > 2 {
        return String::new();
    }
    if !parts.iter().all(|p| p.chars().all(|c| c.is_ascii_digit())) {
        return String::new();
    }
    let (Ok(y), Ok(m), Ok(d)) = (
        parts[0].parse::<i32>(),
        parts[1].parse::<u32>(),
        parts[2].parse::<u32>(),
    ) else {
        return String::new();
    };
    if chrono::NaiveDate::from_ymd_opt(y, m, d).is_none() {
        return String::new();
    }
    format!("{y:04}-{m:02}-{d:02}")
}

/// 按字符截断，避免把多字节字符切坏
pub fn truncate_chars(raw: &str, max: usize) -> String {
    raw.trim().chars().take(max).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quiet_hours_same_day_and_cross_midnight() {
        // 跨午夜：22:00 - 08:00
        assert!(is_quiet_at(22 * 60, "22:00", "08:00"));
        assert!(is_quiet_at(23 * 60 + 59, "22:00", "08:00"));
        assert!(is_quiet_at(0, "22:00", "08:00"));
        assert!(is_quiet_at(2 * 60 + 30, "22:00", "08:00"));
        assert!(is_quiet_at(7 * 60 + 59, "22:00", "08:00"));
        assert!(!is_quiet_at(8 * 60, "22:00", "08:00"));
        assert!(!is_quiet_at(12 * 60, "22:00", "08:00"));
        assert!(!is_quiet_at(21 * 60 + 59, "22:00", "08:00"));

        // 当天区间：12:00 - 14:00
        assert!(!is_quiet_at(11 * 60 + 59, "12:00", "14:00"));
        assert!(is_quiet_at(12 * 60, "12:00", "14:00"));
        assert!(is_quiet_at(13 * 60 + 59, "12:00", "14:00"));
        assert!(!is_quiet_at(14 * 60, "12:00", "14:00"));

        // 留空、相等、格式不对都不算勿扰
        assert!(!is_quiet_at(23 * 60, "", "08:00"));
        assert!(!is_quiet_at(23 * 60, "22:00", ""));
        assert!(!is_quiet_at(23 * 60, "08:00", "08:00"));
        assert!(!is_quiet_at(23 * 60, "abc", "08:00"));
    }

    #[test]
    fn hhmm_and_date_normalize() {
        assert_eq!(parse_hhmm("8:05"), Some(485));
        assert_eq!(parse_hhmm(" 23:59 "), Some(1439));
        assert_eq!(parse_hhmm("24:00"), None);
        assert_eq!(parse_hhmm("12:60"), None);
        assert_eq!(parse_hhmm("12:5"), None);
        assert_eq!(normalize_hhmm("7:30"), "07:30");
        assert_eq!(normalize_hhmm(""), "");
        assert_eq!(normalize_hhmm("bad"), "");

        assert_eq!(normalize_date("2027-1-5"), "2027-01-05");
        assert_eq!(normalize_date(" 2027-01-05 "), "2027-01-05");
        assert_eq!(normalize_date("2027-02-30"), "");
        assert_eq!(normalize_date("2027/01/05"), "");
        assert_eq!(normalize_date(""), "");
    }

    #[test]
    fn defaults_for_new_settings_fields() {
        let s = Settings::default();
        assert_eq!(s.volume, 70);
        assert_eq!(s.quiet_start, "22:00");
        assert_eq!(s.quiet_end, "08:00");
        assert!(s.sound_file.is_empty());
        assert!(s.pomo_task.is_empty());
        assert!(s.world_clocks.is_empty());
        assert!(!s.countdown.enabled);
        assert_eq!(s.countdown.date, "");
        assert!(s.ai.enabled);
        assert_eq!(s.ai.mode, "standard");
        assert!(s.ai.base_url.is_empty());
        assert!(s.ai.model.is_empty());
        assert!(s.ai.api_key.is_empty());
    }
}
