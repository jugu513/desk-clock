use crate::models::*;
use crate::paths;
use crate::stats::Stats;
use crate::timer::SessionState;
use chrono::{DateTime, Local, SecondsFormat};
use serde::de::DeserializeOwned;
use serde::Serialize;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub fn now_str() -> String {
    Local::now().to_rfc3339_opts(SecondsFormat::Secs, false)
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    let mut tmp = path.as_os_str().to_os_string();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    {
        let mut f = fs::File::create(&tmp).map_err(|e| format!("写入失败: {e}"))?;
        f.write_all(bytes).map_err(|e| format!("写入失败: {e}"))?;
        f.sync_all().ok();
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("保存失败: {e}")
    })
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let data = serde_json::to_vec_pretty(value).map_err(|e| format!("序列化失败: {e}"))?;
    write_atomic(path, &data)
}

fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let data = fs::read(path).ok()?;
    match serde_json::from_slice(&data) {
        Ok(v) => Some(v),
        Err(_) => {
            let mut bak = path.as_os_str().to_os_string();
            bak.push(".corrupt");
            let _ = fs::rename(path, PathBuf::from(bak));
            None
        }
    }
}

pub fn dir_size(path: &Path) -> u64 {
    let Ok(meta) = fs::metadata(path) else {
        return 0;
    };
    if meta.is_file() {
        return meta.len();
    }
    let mut total = 0u64;
    if let Ok(rd) = fs::read_dir(path) {
        for entry in rd.flatten() {
            total += dir_size(&entry.path());
        }
    }
    total
}

fn copy_dir_all(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("创建目录失败: {e}"))?;
    let rd = fs::read_dir(src).map_err(|e| format!("读取目录失败: {e}"))?;
    for entry in rd.flatten() {
        let from = entry.path();
        let to = dst.join(entry.file_name());
        if from.is_dir() {
            copy_dir_all(&from, &to)?;
        } else {
            fs::copy(&from, &to).map_err(|e| format!("复制失败: {e}"))?;
        }
    }
    Ok(())
}

fn move_path(from: &Path, to: &Path) -> Result<(), String> {
    if !from.exists() {
        return Ok(());
    }
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    if fs::rename(from, to).is_ok() {
        return Ok(());
    }
    if from.is_dir() {
        copy_dir_all(from, to)?;
        fs::remove_dir_all(from).map_err(|e| format!("移动失败: {e}"))?;
    } else {
        fs::copy(from, to).map_err(|e| format!("移动失败: {e}"))?;
        fs::remove_file(from).map_err(|e| format!("移动失败: {e}"))?;
    }
    Ok(())
}

fn is_dir_empty(path: &Path) -> bool {
    match fs::read_dir(path) {
        Ok(mut rd) => rd.next().is_none(),
        Err(_) => true,
    }
}

pub struct Store {
    pub root_dir: PathBuf,
    pub data_dir: PathBuf,
    pub settings: Settings,
}

impl Store {
    pub fn load() -> Store {
        let root = paths::root_dir();
        Self::load_at(root, None)
    }

    pub fn load_at(root_dir: PathBuf, data_dir_override: Option<PathBuf>) -> Store {
        let _ = fs::create_dir_all(&root_dir);
        let settings_path = root_dir.join("settings.json");
        let had_settings = settings_path.exists();
        let settings: Settings = read_json(&settings_path).unwrap_or_default();
        if !had_settings {
            let _ = write_json(&settings_path, &settings);
        }
        let data_dir = data_dir_override.unwrap_or_else(|| {
            let custom = settings.data_dir.trim();
            if custom.is_empty() {
                root_dir.clone()
            } else {
                PathBuf::from(custom)
            }
        });
        let _ = fs::create_dir_all(data_dir.join("backups"));
        Store {
            root_dir,
            data_dir,
            settings,
        }
    }

    pub fn settings_path(&self) -> PathBuf {
        self.root_dir.join("settings.json")
    }

    pub fn session_path(&self) -> PathBuf {
        self.data_dir.join("session.json")
    }

    pub fn stats_path(&self) -> PathBuf {
        self.data_dir.join("stats.json")
    }

    pub fn ai_history_path(&self) -> PathBuf {
        self.data_dir.join("ai-history.json")
    }

    /// 读取上次退出时的计时 / 番茄会话；文件不存在或损坏返回 None
    pub fn load_session(&self) -> Option<SessionState> {
        read_json(&self.session_path())
    }

    pub fn save_session(&self, session: &SessionState) -> Result<(), String> {
        write_json(&self.session_path(), session)
    }

    pub fn load_stats(&self) -> Stats {
        read_json(&self.stats_path()).unwrap_or_default()
    }

    pub fn save_stats(&self, stats: &Stats) -> Result<(), String> {
        write_json(&self.stats_path(), stats)
    }

    /// 记一次完成的番茄工作阶段，返回更新后的统计
    pub fn record_work(&mut self, date: &str, minutes: u32) -> Result<Stats, String> {
        let mut stats = self.load_stats();
        stats.record_work(date, minutes);
        self.save_stats(&stats)?;
        Ok(stats)
    }

    pub fn clear_stats(&mut self) -> Result<(), String> {
        self.save_stats(&Stats::default())
    }

    /// 智能增强操作记录，新的在前，最多保留 100 条
    pub fn list_ai_history(&self) -> Vec<AiHistoryEntry> {
        read_json(&self.ai_history_path()).unwrap_or_default()
    }

    fn save_ai_history(&self, list: &[AiHistoryEntry]) -> Result<(), String> {
        write_json(&self.ai_history_path(), &list)
    }

    pub fn add_ai_history(&mut self, entry: AiHistoryEntry) -> Result<(), String> {
        let mut list = self.list_ai_history();
        list.insert(0, entry);
        list.truncate(100);
        self.save_ai_history(&list)
    }

    pub fn mark_ai_history_undone(&mut self, id: &str, note: &str) -> Result<(), String> {
        let mut list = self.list_ai_history();
        let Some(pos) = list.iter().position(|e| e.id == id) else {
            return Err("找不到这条操作记录".into());
        };
        if list[pos].undone {
            return Err("这条记录已经撤回过了".into());
        }
        list[pos].undone = true;
        list[pos].undo_note = note.to_string();
        self.save_ai_history(&list)
    }

    pub fn backups_dir(&self) -> PathBuf {
        self.data_dir.join("backups")
    }

    pub fn logs_dir(&self) -> PathBuf {
        self.root_dir.join("logs")
    }

    pub fn paths_info(&self) -> PathsInfo {
        paths::paths_info(&self.data_dir)
    }

    pub fn save_settings_file(&self) -> Result<(), String> {
        write_json(&self.settings_path(), &self.settings)
    }

    pub fn update_settings(&mut self, mut s: Settings) -> Result<Settings, String> {
        s.data_dir = self.settings.data_dir.clone();
        s.last_backup = self.settings.last_backup.clone();
        s.widget_window = self.settings.widget_window.clone();
        s.theme = match s.theme.as_str() {
            "light" | "dark" | "system" => s.theme,
            _ => "system".into(),
        };
        s.widget_style = valid_style(&s.widget_style);
        s.widget_color = valid_widget_color(&s.widget_color);
        s.time_format = if s.time_format == "12" { "12".into() } else { "24".into() };
        s.opacity = s.opacity.clamp(0.35, 1.0);
        s.font_size = s.font_size.clamp(MIN_FONT_SIZE, MAX_FONT_SIZE);
        s.timer_h = s.timer_h.min(99);
        s.timer_m = s.timer_m.min(59);
        s.timer_s = s.timer_s.min(59);
        s.pomodoro_work_min = s.pomodoro_work_min.clamp(1, 180);
        s.pomodoro_break_min = s.pomodoro_break_min.clamp(1, 60);
        s.pomodoro_rounds = s.pomodoro_rounds.clamp(1, 12);
        s.pomo_task = truncate_chars(&s.pomo_task, MAX_POMO_TASK_CHARS);
        s.sound_file = s.sound_file.trim().to_string();
        s.volume = s.volume.min(100);
        s.quiet_start = normalize_hhmm(&s.quiet_start);
        s.quiet_end = normalize_hhmm(&s.quiet_end);
        s.world_clocks = s
            .world_clocks
            .into_iter()
            .filter_map(|w| {
                let tz = w.tz.trim().to_string();
                if tz.is_empty() {
                    return None;
                }
                Some(WorldClock {
                    label: truncate_chars(&w.label, 24),
                    tz,
                })
            })
            .take(MAX_WORLD_CLOCKS)
            .collect();
        s.countdown.label = truncate_chars(&s.countdown.label, 24);
        s.countdown.date = normalize_date(&s.countdown.date);
        s.pomodoro_long_break_min = s.pomodoro_long_break_min.clamp(1, 120);
        s.daily_goal_min = s.daily_goal_min.min(1440);
        s.pomodoro_long_interval = s.pomodoro_long_interval.min(12);
        // 旧数据只有单条 countdown：启用且列表为空时迁移进列表
        if s.countdowns.is_empty() && s.countdown.enabled && !s.countdown.date.is_empty() {
            s.countdowns.push(s.countdown.clone());
        }
        s.countdowns = s
            .countdowns
            .into_iter()
            .map(|c| Countdown {
                enabled: c.enabled,
                label: truncate_chars(c.label.trim(), 24),
                date: normalize_date(&c.date),
                yearly: c.yearly,
            })
            .take(8)
            .collect();
        // 列表第一条同步回旧字段，保持旧版本读取兼容
        if let Some(first) = s.countdowns.first() {
            s.countdown = first.clone();
        } else {
            s.countdown.enabled = false;
            s.countdown.label.clear();
            s.countdown.date.clear();
            s.countdown.yearly = false;
        }
        s.backup_keep = s.backup_keep.clamp(1, 100);
        s.pomo_templates = s
            .pomo_templates
            .into_iter()
            .filter_map(|t| {
                let name = truncate_chars(t.name.trim(), 20);
                let items: Vec<PomoTemplateItem> = t
                    .items
                    .into_iter()
                    .filter_map(|i| {
                        let title = truncate_chars(i.title.trim(), 40);
                        if title.is_empty() {
                            return None;
                        }
                        Some(PomoTemplateItem { title, est: i.est.clamp(1, 20) })
                    })
                    .take(12)
                    .collect();
                if name.is_empty() || items.is_empty() {
                    return None;
                }
                Some(PomoTemplate { name, items })
            })
            .take(8)
            .collect();
        s.mode = valid_mode(&s.mode);
        s.ai.mode = crate::ai::valid_mode(&s.ai.mode);
        s.ai.base_url = s.ai.base_url.trim().trim_end_matches('/').to_string();
        if !crate::ai::valid_base_url(&s.ai.base_url) {
            return Err(crate::ai::AI_BASE_URL_ERROR.into());
        }
        if s.ai.base_url.chars().count() > 300 {
            return Err("接口地址太长".into());
        }
        s.ai.model = s.ai.model.trim().to_string();
        if s.ai.model.chars().count() > 60 {
            return Err("模型名最多 60 个字符".into());
        }
        s.ai.api_key = s.ai.api_key.trim().to_string();
        if s.ai.api_key.chars().count() > 200 {
            return Err("密钥太长".into());
        }
        for hk in [&mut s.hotkey_toggle, &mut s.hotkey_pomodoro] {
            *hk = hk.trim().to_string();
            if hk.is_empty() {
                return Err("热键不能为空".into());
            }
        }
        self.settings = s;
        self.save_settings_file()?;
        Ok(self.settings.clone())
    }

    pub fn set_widget_window_state(&mut self, mut ws: WindowState) -> Result<(), String> {
        ws.w = ws.w.clamp(160, 1600);
        ws.h = ws.h.clamp(90, 1200);
        if ws.scale <= 0.0 {
            ws.scale = 1.0;
        }
        self.settings.widget_window = Some(ws);
        self.save_settings_file()
    }

    pub fn set_mode(&mut self, mode: &str) -> Result<Settings, String> {
        self.settings.mode = valid_mode(mode);
        self.save_settings_file()?;
        Ok(self.settings.clone())
    }

    pub fn set_timer_defaults(&mut self, h: u32, m: u32, s: u32) -> Result<Settings, String> {
        self.settings.timer_h = h.min(99);
        self.settings.timer_m = m.min(59);
        self.settings.timer_s = s.min(59);
        self.save_settings_file()?;
        Ok(self.settings.clone())
    }

    pub fn set_pomo_task(&mut self, task: &str) -> Result<Settings, String> {
        self.settings.pomo_task = truncate_chars(task, MAX_POMO_TASK_CHARS);
        self.save_settings_file()?;
        Ok(self.settings.clone())
    }

    pub fn set_data_dir(&mut self, new_dir: &str) -> Result<Settings, String> {
        let trimmed = new_dir.trim();
        let target = if trimmed.is_empty() {
            self.root_dir.clone()
        } else {
            PathBuf::from(trimmed)
        };
        if !target.is_absolute() {
            return Err("请填绝对路径".into());
        }
        if target == self.data_dir {
            return Ok(self.settings.clone());
        }
        fs::create_dir_all(&target).map_err(|e| format!("创建目录失败: {e}"))?;
        if target != self.root_dir && !is_dir_empty(&target) {
            return Err("目标文件夹不是空的，请选一个空文件夹".into());
        }
        move_path(&self.backups_dir(), &target.join("backups"))?;
        for name in ["session.json", "stats.json", "ai-history.json"] {
            move_path(&self.data_dir.join(name), &target.join(name))?;
        }
        self.data_dir = target.clone();
        self.settings.data_dir = if target == self.root_dir {
            String::new()
        } else {
            target.to_string_lossy().to_string()
        };
        self.save_settings_file()?;
        Ok(self.settings.clone())
    }

    fn zip_add_manifest<W: Write + std::io::Seek>(
        zw: &mut zip::ZipWriter<W>,
        kind: &str,
    ) -> Result<(), String> {
        let manifest = serde_json::json!({
            "app": "桌面时钟",
            "version": 1,
            "kind": kind,
            "exported_at": now_str()
        });
        let opts = zip::write::SimpleFileOptions::default();
        zw.start_file("manifest.json", opts).map_err(|e| format!("打包失败: {e}"))?;
        zw.write_all(manifest.to_string().as_bytes())
            .map_err(|e| format!("打包失败: {e}"))?;
        Ok(())
    }

    fn write_settings_zip<W: Write + std::io::Seek>(&self, zw: &mut zip::ZipWriter<W>, kind: &str) -> Result<(), String> {
        Self::zip_add_manifest(zw, kind)?;
        // 备份和导出都不带 AI 密钥
        let mut masked = self.settings.clone();
        masked.ai.api_key.clear();
        let settings = serde_json::to_vec_pretty(&masked).map_err(|e| format!("序列化失败: {e}"))?;
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        zw.start_file("settings.json", opts).map_err(|e| format!("打包失败: {e}"))?;
        zw.write_all(&settings).map_err(|e| format!("打包失败: {e}"))?;
        // 操作记录不含密钥，随备份和导出一起打包
        if let Ok(history) = fs::read(self.ai_history_path()) {
            zw.start_file("ai-history.json", opts).map_err(|e| format!("打包失败: {e}"))?;
            zw.write_all(&history).map_err(|e| format!("打包失败: {e}"))?;
        }
        Ok(())
    }

    pub fn create_backup(&mut self) -> Result<PathBuf, String> {
        fs::create_dir_all(self.backups_dir()).map_err(|e| format!("创建备份目录失败: {e}"))?;
        let ts = Local::now().format("%Y%m%d-%H%M%S%3f").to_string();
        let mut path = self.backups_dir().join(format!("桌面时钟-backup-{ts}.zip"));
        let mut n = 2;
        while path.exists() {
            path = self.backups_dir().join(format!("桌面时钟-backup-{ts}-{n}.zip"));
            n += 1;
        }
        let tmp = self.backups_dir().join(format!(".backup-{ts}.tmp"));
        {
            let file = fs::File::create(&tmp).map_err(|e| format!("创建备份失败: {e}"))?;
            let mut zw = zip::ZipWriter::new(file);
            self.write_settings_zip(&mut zw, "backup")?;
            zw.finish().map_err(|e| format!("打包失败: {e}"))?;
        }
        fs::rename(&tmp, &path).map_err(|e| format!("保存备份失败: {e}"))?;
        self.settings.last_backup = Some(now_str());
        self.save_settings_file()?;
        self.rotate_backups();
        Ok(path)
    }

    pub fn backup_files(&self) -> Vec<PathBuf> {
        let mut files: Vec<PathBuf> = fs::read_dir(self.backups_dir())
            .map(|rd| {
                rd.flatten()
                    .map(|e| e.path())
                    .filter(|p| {
                        p.file_name()
                            .and_then(|n| n.to_str())
                            .map(|n| n.starts_with("桌面时钟-backup-") && n.ends_with(".zip"))
                            .unwrap_or(false)
                    })
                    .collect()
            })
            .unwrap_or_default();
        files.sort();
        files.reverse();
        files
    }

    fn rotate_backups(&self) {
        let keep = self.settings.backup_keep.max(1) as usize;
        for old in self.backup_files().into_iter().skip(keep) {
            let _ = fs::remove_file(old);
        }
    }

    pub fn backup_due(&self) -> bool {
        let Some(raw) = self.settings.last_backup.as_deref() else {
            return true;
        };
        let Ok(dt) = DateTime::parse_from_rfc3339(raw) else {
            return true;
        };
        (Local::now() - dt.with_timezone(&Local)).num_hours() >= 24
    }

    pub fn clear_backups(&mut self) -> Result<(), String> {
        for f in self.backup_files() {
            let _ = fs::remove_file(f);
        }
        self.settings.last_backup = None;
        self.save_settings_file()
    }

    pub fn export_zip(&self, dest: &Path) -> Result<PathBuf, String> {
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
        }
        let tmp = dest.with_extension("zip.tmp");
        {
            let file = fs::File::create(&tmp).map_err(|e| format!("创建导出文件失败: {e}"))?;
            let mut zw = zip::ZipWriter::new(file);
            self.write_settings_zip(&mut zw, "export")?;
            zw.finish().map_err(|e| format!("打包失败: {e}"))?;
        }
        fs::rename(&tmp, dest).map_err(|e| format!("保存导出文件失败: {e}"))?;
        Ok(dest.to_path_buf())
    }

    pub fn import_path(&mut self, path: &Path) -> Result<ImportResult, String> {
        if !path.exists() {
            return Err("文件不存在".into());
        }
        if !path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("zip"))
            .unwrap_or(false)
        {
            return Err("只支持导入 .zip 备份".into());
        }
        let file = fs::File::open(path).map_err(|e| format!("打开失败: {e}"))?;
        let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("不是有效的 zip: {e}"))?;
        let mut raw: Option<String> = None;
        for i in 0..archive.len() {
            let Ok(mut f) = archive.by_index(i) else {
                continue;
            };
            let Some(enclosed) = f.enclosed_name() else {
                continue;
            };
            let name = enclosed.to_string_lossy().replace('\\', "/");
            if name == "settings.json" || name.ends_with("/settings.json") {
                let mut s = String::new();
                if f.read_to_string(&mut s).is_ok() {
                    raw = Some(s);
                    break;
                }
            }
        }
        let Some(raw) = raw else {
            return Err("压缩包里没有 settings.json，不是桌面时钟导出的文件".into());
        };
        let mut imported: Settings = serde_json::from_str(&raw).map_err(|_| "settings.json 格式不对".to_string())?;
        // 备份里不带密钥，导入时保留本机已有的密钥
        if imported.ai.api_key.trim().is_empty() {
            imported.ai.api_key = self.settings.ai.api_key.clone();
        }
        self.update_settings(imported)?;
        Ok(ImportResult { imported: 1, skipped: 0 })
    }

    pub fn data_usage(&self) -> DataUsage {
        let backups = self.backup_files();
        DataUsage {
            paths: self.paths_info(),
            data_bytes: dir_size(&self.data_dir),
            settings_bytes: fs::metadata(self.settings_path()).map(|m| m.len()).unwrap_or(0),
            backups_bytes: dir_size(&self.backups_dir()),
            backup_count: backups.len(),
            webview_bytes: dir_size(&paths::webview_dir()),
            program_bytes: dir_size(&paths::program_dir()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn new_store() -> (tempfile::TempDir, Store) {
        let dir = tempdir().unwrap();
        let root = dir.path().to_path_buf();
        let store = Store::load_at(root, Some(dir.path().to_path_buf()));
        (dir, store)
    }

    #[test]
    fn defaults_and_settings_clamp() {
        let (_dir, mut store) = new_store();
        let s = store.settings.clone();
        assert_eq!(s.theme, "system");
        assert_eq!(s.widget_style, "card");
        assert_eq!(s.widget_color, "paper");
        assert_eq!(s.font_size, 48);
        assert_eq!(s.timer_m, 5);
        assert_eq!(s.pomodoro_work_min, 25);
        assert_eq!(s.pomodoro_break_min, 5);
        assert_eq!(s.pomodoro_rounds, 4);
        assert!(s.autostart);
        assert_eq!(s.hotkey_toggle, "Ctrl+Alt+T");
        assert_eq!(s.hotkey_pomodoro, "Ctrl+Alt+P");
        assert_eq!(s.backup_keep, 10);

        let mut next = s.clone();
        next.theme = "weird".into();
        next.widget_style = "x".into();
        next.widget_color = "x".into();
        next.time_format = "12".into();
        next.opacity = 0.1;
        next.font_size = 999;
        next.pomodoro_work_min = 0;
        next.pomodoro_break_min = 999;
        next.pomodoro_rounds = 0;
        next.backup_keep = 0;
        next.timer_h = 200;
        next.timer_m = 200;
        next.timer_s = 200;
        next.hotkey_toggle = "  Ctrl+Alt+K  ".into();
        next.mode = "nope".into();
        let saved = store.update_settings(next).unwrap();
        assert_eq!(saved.theme, "system");
        assert_eq!(saved.widget_style, "card");
        assert_eq!(saved.widget_color, "paper");
        assert_eq!(saved.time_format, "12");
        assert_eq!(saved.opacity, 0.35);
        assert_eq!(saved.font_size, MAX_FONT_SIZE);
        assert_eq!(saved.pomodoro_work_min, 1);
        assert_eq!(saved.pomodoro_break_min, 60);
        assert_eq!(saved.pomodoro_rounds, 1);
        assert_eq!(saved.backup_keep, 1);
        assert_eq!(saved.timer_h, 99);
        assert_eq!(saved.timer_m, 59);
        assert_eq!(saved.timer_s, 59);
        assert_eq!(saved.hotkey_toggle, "Ctrl+Alt+K");
        assert_eq!(saved.mode, "clock");

        let mut bad = store.settings.clone();
        bad.hotkey_toggle = "   ".into();
        assert!(store.update_settings(bad).is_err());

        // 重新加载后设置还在
        let reloaded = Store::load_at(store.root_dir.clone(), Some(store.data_dir.clone()));
        assert_eq!(reloaded.settings.font_size, MAX_FONT_SIZE);
        assert_eq!(reloaded.settings.hotkey_toggle, "Ctrl+Alt+K");
    }

    #[test]
    fn window_state_and_mode_saved() {
        let (_dir, mut store) = new_store();
        let ws = WindowState {
            x: -1200,
            y: 80,
            w: 9000,
            h: 10,
            monitor: "\\\\.\\DISPLAY2".into(),
            scale: 1.5,
        };
        store.set_widget_window_state(ws).unwrap();
        let saved = store.settings.widget_window.clone().unwrap();
        assert_eq!(saved.x, -1200);
        assert_eq!(saved.w, 1600);
        assert_eq!(saved.h, 90);
        assert_eq!(saved.scale, 1.5);

        store.set_mode("pomodoro").unwrap();
        let reloaded = Store::load_at(store.root_dir.clone(), Some(store.data_dir.clone()));
        assert_eq!(reloaded.settings.mode, "pomodoro");
        assert!(reloaded.settings.widget_window.is_some());

        // update_settings 不会覆盖窗口位置
        let mut s = reloaded.settings.clone();
        s.widget_window = None;
        let saved = store.update_settings(s).unwrap();
        assert!(saved.widget_window.is_some());
    }

    #[test]
    fn pomo_templates_normalized() {
        let (_dir, mut store) = new_store();
        let mut s = store.settings.clone();
        s.pomo_templates = vec![
            PomoTemplate {
                name: "  写周报  ".into(),
                items: vec![
                    PomoTemplateItem { title: "  写周报 ".into(), est: 99 },
                    PomoTemplateItem { title: "   ".into(), est: 1 },
                    PomoTemplateItem { title: "复盘".into(), est: 0 },
                ],
            },
            PomoTemplate { name: "  ".into(), items: vec![PomoTemplateItem { title: "x".into(), est: 1 }] },
            PomoTemplate { name: "空".into(), items: vec![] },
        ];
        let saved = store.update_settings(s).unwrap();
        assert_eq!(saved.pomo_templates.len(), 1);
        assert_eq!(saved.pomo_templates[0].name, "写周报");
        assert_eq!(saved.pomo_templates[0].items.len(), 2);
        assert_eq!(saved.pomo_templates[0].items[0].title, "写周报");
        assert_eq!(saved.pomo_templates[0].items[0].est, 20);
        assert_eq!(saved.pomo_templates[0].items[1].est, 1);
        let reloaded = Store::load_at(store.root_dir.clone(), Some(store.data_dir.clone()));
        assert_eq!(reloaded.settings.pomo_templates[0].items.len(), 2);
    }

    #[test]
    fn backup_rotation_and_export_import() {
        let (dir, mut store) = new_store();
        store.settings.backup_keep = 2;
        store.save_settings_file().unwrap();
        let p1 = store.create_backup().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        let p2 = store.create_backup().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        let p3 = store.create_backup().unwrap();
        assert!(!p1.exists());
        assert!(p2.exists() && p3.exists());
        assert_eq!(store.backup_files().len(), 2);
        assert!(!store.backup_due());

        let mut changed = store.settings.clone();
        changed.font_size = 72;
        changed.widget_color = "dark".into();
        changed.show_lunar = true;
        changed.pomodoro_work_min = 30;
        store.update_settings(changed).unwrap();

        let export = dir.path().join("export.zip");
        store.export_zip(&export).unwrap();
        let dir2 = tempdir().unwrap();
        let mut store2 = Store::load_at(dir2.path().to_path_buf(), Some(dir2.path().to_path_buf()));
        let res = store2.import_path(&export).unwrap();
        assert_eq!(res.imported, 1);
        assert_eq!(store2.settings.font_size, 72);
        assert_eq!(store2.settings.widget_color, "dark");
        assert!(store2.settings.show_lunar);
        assert_eq!(store2.settings.pomodoro_work_min, 30);

        // 不是桌面时钟的 zip 报错
        let bad = dir.path().join("bad.zip");
        {
            let f = fs::File::create(&bad).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            zw.start_file("hello.txt", zip::write::SimpleFileOptions::default()).unwrap();
            zw.write_all(b"hi").unwrap();
            zw.finish().unwrap();
        }
        assert!(store2.import_path(&bad).is_err());
        assert!(store2.import_path(dir.path()).is_err());

        store2.clear_backups().unwrap();
        assert_eq!(store2.backup_files().len(), 0);
        assert!(store2.backup_due());
    }

    #[test]
    fn new_settings_sanitized() {
        let (_dir, mut store) = new_store();
        let mut s = store.settings.clone();
        s.volume = 250;
        s.sound_file = "  D:\\sounds\\bell.mp3  ".into();
        s.quiet_start = "21:5".into();
        s.quiet_end = "7:30".into();
        s.pomo_task = "  写周报  ".into();
        s.daily_goal_min = 9999;
        s.breath_guide = false;
        s.world_clocks = vec![
            WorldClock { label: " 东京 ".into(), tz: " Asia/Tokyo ".into() },
            WorldClock { label: "空".into(), tz: "   ".into() },
            WorldClock { label: "".into(), tz: "Europe/London".into() },
        ];
        s.countdown = Countdown {
            enabled: true,
            label: "  发版 ".into(),
            date: "2027-2-5".into(),
            yearly: false,
        };
        let saved = store.update_settings(s).unwrap();
        assert_eq!(saved.volume, 100);
        assert_eq!(saved.sound_file, "D:\\sounds\\bell.mp3");
        assert_eq!(saved.quiet_start, "");
        assert_eq!(saved.quiet_end, "07:30");
        assert_eq!(saved.pomo_task, "写周报");
        assert_eq!(saved.daily_goal_min, 1440);
        assert!(!saved.breath_guide);
        assert_eq!(saved.world_clocks.len(), 2);
        assert_eq!(saved.world_clocks[0].label, "东京");
        assert_eq!(saved.world_clocks[0].tz, "Asia/Tokyo");
        assert_eq!(saved.world_clocks[1].tz, "Europe/London");
        assert!(saved.countdown.enabled);
        assert_eq!(saved.countdowns.len(), 1);
        assert_eq!(saved.countdown.label, "发版");
        assert_eq!(saved.countdown.date, "2027-02-05");

        let mut bad_date = store.settings.clone();
        bad_date.countdowns[0].date = "2027-13-40".into();
        bad_date.volume = 0;
        let saved = store.update_settings(bad_date).unwrap();
        assert_eq!(saved.countdown.date, "");
        assert_eq!(saved.volume, 0);

        // 任务名单独保存
        let saved = store.set_pomo_task("  背单词  ").unwrap();
        assert_eq!(saved.pomo_task, "背单词");
        let reloaded = Store::load_at(store.root_dir.clone(), Some(store.data_dir.clone()));
        assert_eq!(reloaded.settings.pomo_task, "背单词");
    }

    #[test]
    fn set_data_dir_moves_backups() {
        let (dir, mut store) = new_store();
        store.create_backup().unwrap();
        assert_eq!(store.backup_files().len(), 1);
        store.save_session(&SessionState { mode: "timer".into(), ..Default::default() }).unwrap();
        store.record_work("2027-01-01", 25).unwrap();

        let target = dir.path().join("custom-data");
        fs::create_dir_all(&target).unwrap();
        let saved = store.set_data_dir(target.to_string_lossy().as_ref()).unwrap();
        assert_eq!(saved.data_dir, target.to_string_lossy());
        assert_eq!(store.data_dir, target);
        assert_eq!(store.backup_files().len(), 1);
        assert!(target.join("backups").is_dir());
        assert!(target.join("session.json").is_file());
        assert!(target.join("stats.json").is_file());
        assert_eq!(store.load_session().unwrap().mode, "timer");
        assert_eq!(store.load_stats().day("2027-01-01").rounds, 1);

        // 非空目录不允许
        let other = dir.path().join("other");
        fs::create_dir_all(&other).unwrap();
        fs::write(other.join("x.txt"), b"x").unwrap();
        assert!(store.set_data_dir(other.to_string_lossy().as_ref()).is_err());
        // 相对路径不允许
        assert!(store.set_data_dir("relative/path").is_err());

        // 恢复默认目录
        let saved = store.set_data_dir("").unwrap();
        assert_eq!(saved.data_dir, "");
        assert_eq!(store.data_dir, store.root_dir);
        assert_eq!(store.backup_files().len(), 1);

        let usage = store.data_usage();
        assert_eq!(usage.backup_count, 1);
        assert!(usage.backups_bytes > 0);
        assert!(usage.settings_bytes > 0);
    }

    #[test]
    fn ai_history_persist_limit_and_undo() {
        let (dir, mut store) = new_store();
        assert!(store.list_ai_history().is_empty());
        for i in 0..105 {
            let entry = AiHistoryEntry {
                id: format!("h-{i}"),
                at: "2027-01-01 10:00:00".into(),
                instruction: format!("指令 {i}"),
                mode: "standard".into(),
                plan: "timer 25m".into(),
                undo_data: "{\"mode\":\"clock\"}".into(),
                undoable: true,
                ..Default::default()
            };
            store.add_ai_history(entry).unwrap();
        }
        let list = store.list_ai_history();
        assert_eq!(list.len(), 100);
        assert_eq!(list[0].id, "h-104");
        assert_eq!(list[99].id, "h-5");
        let reloaded = Store::load_at(store.root_dir.clone(), Some(store.data_dir.clone()));
        assert_eq!(reloaded.list_ai_history()[0].id, "h-104");

        store.mark_ai_history_undone("h-104", "已撤回").unwrap();
        let after = store.list_ai_history();
        assert!(after[0].undone);
        assert_eq!(after[0].undo_note, "已撤回");
        let err = store.mark_ai_history_undone("h-104", "再撤").unwrap_err();
        assert_eq!(err, "这条记录已经撤回过了");
        assert!(store.mark_ai_history_undone("h-none", "x").is_err());

        // 备份包含 ai-history.json，且不带密钥
        store.settings.ai.api_key = "sk-secret".into();
        store.save_settings_file().unwrap();
        let backup = store.create_backup().unwrap();
        let file = fs::File::open(&backup).unwrap();
        let mut archive = zip::ZipArchive::new(file).unwrap();
        let mut raw = String::new();
        archive.by_name("ai-history.json").unwrap().read_to_string(&mut raw).unwrap();
        assert!(raw.contains("h-104"));
        assert!(!raw.contains("sk-secret"));

        // 改数据目录会带着 ai-history.json 一起走
        let target = dir.path().join("custom-ai-data");
        fs::create_dir_all(&target).unwrap();
        store.set_data_dir(target.to_string_lossy().as_ref()).unwrap();
        assert!(target.join("ai-history.json").is_file());
        assert_eq!(store.list_ai_history().len(), 100);
    }

    #[test]
    fn ai_settings_sanitized_and_backup_without_key() {
        let (dir, mut store) = new_store();
        let mut s = store.settings.clone();
        s.ai.enabled = false;
        s.ai.mode = "weird".into();
        s.ai.base_url = " https://example.com/v1/ ".into();
        s.ai.model = " custom ".into();
        s.ai.api_key = " sk-secret ".into();
        let saved = store.update_settings(s).unwrap();
        assert!(!saved.ai.enabled);
        assert_eq!(saved.ai.mode, "standard");
        assert_eq!(saved.ai.base_url, "https://example.com/v1");
        assert_eq!(saved.ai.model, "custom");
        assert_eq!(saved.ai.api_key, "sk-secret");

        let mut bad = store.settings.clone();
        bad.ai.base_url = "ftp://example.com".into();
        assert_eq!(store.update_settings(bad).unwrap_err(), crate::ai::AI_BASE_URL_ERROR);
        let mut plain = store.settings.clone();
        plain.ai.base_url = "http://example.com/v1".into();
        assert_eq!(store.update_settings(plain).unwrap_err(), crate::ai::AI_BASE_URL_ERROR);
        let mut lookalike = store.settings.clone();
        lookalike.ai.base_url = "http://localhost.evil.com/v1".into();
        assert!(store.update_settings(lookalike).is_err());

        // 本机调试允许 http://localhost 与 http://127.0.0.1（可带端口和路径）
        for base in ["http://localhost:11434/v1", "http://127.0.0.1:8080/v1"] {
            let mut local = store.settings.clone();
            local.ai.base_url = base.into();
            local.ai.model = "custom".into();
            local.ai.api_key = "sk-local".into();
            let saved = store.update_settings(local).unwrap();
            assert_eq!(saved.ai.base_url, base);
        }
        let mut back = store.settings.clone();
        back.ai.base_url = " https://example.com/v1/ ".into();
        back.ai.model = " custom ".into();
        back.ai.api_key = " sk-secret ".into();
        let saved = store.update_settings(back).unwrap();
        assert_eq!(saved.ai.base_url, "https://example.com/v1");
        assert_eq!(saved.ai.model, "custom");
        assert_eq!(saved.ai.api_key, "sk-secret");

        let mut long = store.settings.clone();
        long.ai.model = "x".repeat(61);
        assert!(store.update_settings(long).is_err());
        let mut long_key = store.settings.clone();
        long_key.ai.api_key = "k".repeat(201);
        assert!(store.update_settings(long_key).is_err());

        let mut precise = store.settings.clone();
        precise.ai.mode = "precise".into();
        store.update_settings(precise).unwrap();
        assert_eq!(store.settings.ai.mode, "precise");

        // 备份和导出都不带 api_key
        let backup = store.create_backup().unwrap();
        let export = dir.path().join("export.zip");
        store.export_zip(&export).unwrap();
        for path in [backup, export] {
            let file = fs::File::open(&path).unwrap();
            let mut archive = zip::ZipArchive::new(file).unwrap();
            let mut raw = String::new();
            let mut f = archive.by_name("settings.json").unwrap();
            f.read_to_string(&mut raw).unwrap();
            assert!(!raw.contains("sk-secret"));
            let parsed: Settings = serde_json::from_str(&raw).unwrap();
            assert_eq!(parsed.ai.mode, "precise");
            assert!(parsed.ai.api_key.is_empty());
        }

        // 导入备份保留本机密钥与 ai.mode
        let dir2 = tempdir().unwrap();
        let mut store2 = Store::load_at(dir2.path().to_path_buf(), Some(dir2.path().to_path_buf()));
        store2.settings.ai.api_key = "sk-local".into();
        store2.save_settings_file().unwrap();
        store2.import_path(&dir.path().join("export.zip")).unwrap();
        assert_eq!(store2.settings.ai.api_key, "sk-local");
        assert_eq!(store2.settings.ai.mode, "precise");
    }
}
