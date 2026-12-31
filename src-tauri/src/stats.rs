use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// 某一天完成的番茄统计
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct DayStats {
    #[serde(default)]
    pub rounds: u32,
    #[serde(default)]
    pub minutes: u32,
}

/// stats.json：{ "days": { "YYYY-MM-DD": { rounds, minutes } } }
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Stats {
    #[serde(default)]
    pub days: BTreeMap<String, DayStats>,
}

impl Stats {
    /// 记一次完成的工作阶段
    pub fn record_work(&mut self, date: &str, minutes: u32) {
        let date = date.trim();
        if date.is_empty() {
            return;
        }
        let day = self.days.entry(date.to_string()).or_default();
        day.rounds = day.rounds.saturating_add(1);
        day.minutes = day.minutes.saturating_add(minutes);
    }

    #[cfg(test)]
    pub fn day(&self, date: &str) -> DayStats {
        self.days.get(date).cloned().unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Store;
    use tempfile::tempdir;

    fn new_store() -> (tempfile::TempDir, Store) {
        let dir = tempdir().unwrap();
        let root = dir.path().to_path_buf();
        let store = Store::load_at(root.clone(), Some(root));
        (dir, store)
    }

    #[test]
    fn record_and_reload() {
        let (_dir, mut store) = new_store();
        assert!(store.load_stats().days.is_empty());

        let stats = store.record_work("2027-01-01", 25).unwrap();
        assert_eq!(stats.day("2027-01-01").rounds, 1);
        assert_eq!(stats.day("2027-01-01").minutes, 25);

        store.record_work("2027-01-01", 25).unwrap();
        store.record_work("2027-01-02", 30).unwrap();

        // 重新加载（模拟重启）
        let reloaded = Store::load_at(store.root_dir.clone(), Some(store.data_dir.clone()));
        let stats = reloaded.load_stats();
        assert_eq!(stats.day("2027-01-01").rounds, 2);
        assert_eq!(stats.day("2027-01-01").minutes, 50);
        assert_eq!(stats.day("2027-01-02").rounds, 1);
        assert_eq!(stats.day("2027-01-02").minutes, 30);
        assert_eq!(stats.day("2027-01-03").rounds, 0);
        assert_eq!(stats.days.len(), 2);
        assert!(store.stats_path().ends_with("stats.json"));
    }

    #[test]
    fn clear_and_invalid_input() {
        let (_dir, mut store) = new_store();
        store.record_work("2027-01-01", 25).unwrap();
        // 空日期不记
        let stats = store.record_work("  ", 25).unwrap();
        assert_eq!(stats.days.len(), 1);

        store.clear_stats().unwrap();
        assert!(store.load_stats().days.is_empty());
        assert!(store.stats_path().exists());
    }

    #[test]
    fn day_stats_accumulates_saturating() {
        let mut s = Stats::default();
        s.record_work("2027-01-01", 25);
        s.record_work("2027-01-01", 5);
        assert_eq!(s.day("2027-01-01").rounds, 2);
        assert_eq!(s.day("2027-01-01").minutes, 30);
        assert!(s.day("2027-01-02").rounds == 0);
    }
}
