use crate::models::{valid_mode, Settings, TimerSnapshot};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn timer_ms(h: u32, m: u32, s: u32) -> u64 {
    let secs = h.min(99) as u64 * 3600 + m.min(59) as u64 * 60 + s.min(59) as u64;
    secs * 1000
}

fn ceil_sec(ms: u64) -> u64 {
    if ms == 0 {
        0
    } else {
        ms.div_ceil(1000) * 1000
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum TimerEvent {
    TimerDone,
    /// 第 round 轮工作结束，已切到休息
    WorkDone { round: u32 },
    /// 休息结束，已切到第 round 轮工作
    BreakDone { round: u32 },
    /// 全部轮次完成
    PomodoroDone,
}

impl TimerEvent {
    pub fn kind(&self) -> &'static str {
        match self {
            TimerEvent::TimerDone => "timer_done",
            TimerEvent::WorkDone { .. } => "work_done",
            TimerEvent::BreakDone { .. } => "break_done",
            TimerEvent::PomodoroDone => "pomodoro_done",
        }
    }
}

pub struct TimerEngine {
    pub mode: String,
    pub timer_total_ms: u64,
    pub timer_remaining_ms: u64,
    timer_end_ms: Option<i64>,
    pub timer_running: bool,
    pub timer_started: bool,
    pub pomo_work_ms: u64,
    pub pomo_break_ms: u64,
    pub pomo_rounds: u32,
    pub pomo_round: u32,
    pub pomo_phase: String,
    pub pomo_remaining_ms: u64,
    pomo_end_ms: Option<i64>,
    pub pomo_running: bool,
    pub pomo_started: bool,
    pub pomo_done: bool,
}

impl TimerEngine {
    pub fn from_settings(s: &Settings) -> Self {
        let mut e = TimerEngine {
            mode: valid_mode(&s.mode),
            timer_total_ms: 0,
            timer_remaining_ms: 0,
            timer_end_ms: None,
            timer_running: false,
            timer_started: false,
            pomo_work_ms: 0,
            pomo_break_ms: 0,
            pomo_rounds: 1,
            pomo_round: 1,
            pomo_phase: "work".into(),
            pomo_remaining_ms: 0,
            pomo_end_ms: None,
            pomo_running: false,
            pomo_started: false,
            pomo_done: false,
        };
        e.apply_settings(s);
        e
    }

    /// 设置变化后同步时长。正在跑的计时不动；空闲且没改过时长的计时器跟随新默认值。
    pub fn apply_settings(&mut self, s: &Settings) {
        let work = s.pomodoro_work_min.clamp(1, 180) as u64 * 60_000;
        let brk = s.pomodoro_break_min.clamp(1, 60) as u64 * 60_000;
        let rounds = s.pomodoro_rounds.clamp(1, 12);
        let timer_total = timer_ms(s.timer_h, s.timer_m, s.timer_s).max(1000);

        if !self.timer_running && self.timer_remaining_ms == self.timer_total_ms {
            self.timer_remaining_ms = timer_total;
        }
        self.timer_total_ms = timer_total;

        let phase_dur = if self.pomo_phase == "break" {
            self.pomo_break_ms
        } else {
            self.pomo_work_ms
        };
        if !self.pomo_running && self.pomo_remaining_ms == phase_dur {
            self.pomo_remaining_ms = if self.pomo_phase == "break" { brk } else { work };
        }
        self.pomo_work_ms = work;
        self.pomo_break_ms = brk;
        self.pomo_rounds = rounds;
        if self.pomo_round > rounds {
            self.pomo_round = 1;
            self.pomo_phase = "work".into();
            self.pomo_remaining_ms = work;
            self.pomo_running = false;
            self.pomo_end_ms = None;
            self.pomo_started = false;
            self.pomo_done = false;
        }
    }

    pub fn set_mode(&mut self, mode: &str) {
        self.mode = valid_mode(mode);
    }

    pub fn timer_set(&mut self, h: u32, m: u32, s: u32) -> Result<(), String> {
        let total = timer_ms(h, m, s);
        if total == 0 {
            return Err("时间不能为 0".into());
        }
        self.timer_total_ms = total;
        self.timer_remaining_ms = total;
        self.timer_running = false;
        self.timer_started = false;
        self.timer_end_ms = None;
        Ok(())
    }

    fn current_timer_remaining(&self, now: i64) -> u64 {
        if self.timer_running {
            self.timer_end_ms.map(|e| (e - now).max(0) as u64).unwrap_or(0)
        } else {
            self.timer_remaining_ms
        }
    }

    fn current_pomo_remaining(&self, now: i64) -> u64 {
        if self.pomo_running {
            self.pomo_end_ms.map(|e| (e - now).max(0) as u64).unwrap_or(0)
        } else {
            self.pomo_remaining_ms
        }
    }

    pub fn timer_start(&mut self, now: i64) {
        if self.timer_running {
            return;
        }
        if self.timer_remaining_ms == 0 {
            self.timer_remaining_ms = self.timer_total_ms;
        }
        if self.timer_remaining_ms == 0 {
            return;
        }
        self.timer_running = true;
        self.timer_started = true;
        self.timer_end_ms = Some(now + self.timer_remaining_ms as i64);
    }

    pub fn timer_pause(&mut self, now: i64) {
        if !self.timer_running {
            return;
        }
        self.timer_remaining_ms = self.current_timer_remaining(now);
        self.timer_running = false;
        self.timer_end_ms = None;
    }

    pub fn timer_toggle(&mut self, now: i64) {
        if self.timer_running {
            self.timer_pause(now);
        } else {
            self.timer_start(now);
        }
    }

    pub fn timer_reset(&mut self) {
        self.timer_running = false;
        self.timer_started = false;
        self.timer_end_ms = None;
        self.timer_remaining_ms = self.timer_total_ms;
    }

    fn pomo_phase_ms(&self) -> u64 {
        if self.pomo_phase == "break" {
            self.pomo_break_ms
        } else {
            self.pomo_work_ms
        }
    }

    pub fn pomodoro_start(&mut self, now: i64) {
        if self.pomo_running {
            return;
        }
        if self.pomo_remaining_ms == 0 {
            self.pomo_remaining_ms = self.pomo_phase_ms();
        }
        if self.pomo_remaining_ms == 0 {
            return;
        }
        self.pomo_running = true;
        self.pomo_started = true;
        self.pomo_done = false;
        self.pomo_end_ms = Some(now + self.pomo_remaining_ms as i64);
    }

    pub fn pomodoro_pause(&mut self, now: i64) {
        if !self.pomo_running {
            return;
        }
        self.pomo_remaining_ms = self.current_pomo_remaining(now);
        self.pomo_running = false;
        self.pomo_end_ms = None;
    }

    pub fn pomodoro_toggle(&mut self, now: i64) {
        if self.pomo_running {
            self.pomodoro_pause(now);
        } else {
            self.pomodoro_start(now);
        }
    }

    pub fn pomodoro_reset(&mut self) {
        self.pomo_running = false;
        self.pomo_started = false;
        self.pomo_end_ms = None;
        self.pomo_round = 1;
        self.pomo_phase = "work".into();
        self.pomo_remaining_ms = self.pomo_work_ms;
        self.pomo_done = false;
    }

    pub fn pomodoro_skip(&mut self, now: i64) {
        if self.pomo_phase == "work" {
            self.pomo_phase = "break".into();
            self.pomo_remaining_ms = self.pomo_break_ms;
        } else if self.pomo_round >= self.pomo_rounds {
            self.pomo_running = false;
            self.pomo_end_ms = None;
            self.pomo_round = 1;
            self.pomo_phase = "work".into();
            self.pomo_remaining_ms = self.pomo_work_ms;
            self.pomo_started = false;
            self.pomo_done = false;
            return;
        } else {
            self.pomo_round += 1;
            self.pomo_phase = "work".into();
            self.pomo_remaining_ms = self.pomo_work_ms;
        }
        self.pomo_done = false;
        self.pomo_started = false;
        if self.pomo_running {
            self.pomo_started = true;
            self.pomo_end_ms = Some(now + self.pomo_remaining_ms as i64);
        }
    }

    pub fn tick(&mut self, now: i64) -> Vec<TimerEvent> {
        let mut events = Vec::new();
        if self.timer_running && self.current_timer_remaining(now) == 0 {
            self.timer_running = false;
            self.timer_started = false;
            self.timer_end_ms = None;
            self.timer_remaining_ms = 0;
            events.push(TimerEvent::TimerDone);
        }
        if self.pomo_running && self.current_pomo_remaining(now) == 0 {
            if self.pomo_phase == "work" {
                let round = self.pomo_round;
                self.pomo_phase = "break".into();
                self.pomo_remaining_ms = self.pomo_break_ms;
                self.pomo_end_ms = Some(now + self.pomo_break_ms as i64);
                self.pomo_started = true;
                events.push(TimerEvent::WorkDone { round });
            } else if self.pomo_round >= self.pomo_rounds {
                self.pomo_running = false;
                self.pomo_end_ms = None;
                self.pomo_round = 1;
                self.pomo_phase = "work".into();
                self.pomo_remaining_ms = self.pomo_work_ms;
                self.pomo_started = false;
                self.pomo_done = true;
                events.push(TimerEvent::PomodoroDone);
            } else {
                self.pomo_round += 1;
                self.pomo_phase = "work".into();
                self.pomo_remaining_ms = self.pomo_work_ms;
                self.pomo_end_ms = Some(now + self.pomo_work_ms as i64);
                self.pomo_started = true;
                events.push(TimerEvent::BreakDone { round: self.pomo_round });
            }
        }
        events
    }

    pub fn snapshot(&self, now: i64) -> TimerSnapshot {
        TimerSnapshot {
            mode: self.mode.clone(),
            timer_total_ms: self.timer_total_ms,
            timer_remaining_ms: ceil_sec(self.current_timer_remaining(now)),
            timer_running: self.timer_running,
            timer_started: self.timer_started,
            pomo_work_ms: self.pomo_work_ms,
            pomo_break_ms: self.pomo_break_ms,
            pomo_rounds: self.pomo_rounds,
            pomo_round: self.pomo_round,
            pomo_phase: self.pomo_phase.clone(),
            pomo_remaining_ms: ceil_sec(self.current_pomo_remaining(now)),
            pomo_running: self.pomo_running,
            pomo_started: self.pomo_started,
            pomo_done: self.pomo_done,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{valid_style, valid_widget_color};

    fn settings() -> Settings {
        Settings::default()
    }

    #[test]
    fn timer_start_pause_resume_reset() {
        let mut e = TimerEngine::from_settings(&settings());
        assert_eq!(e.timer_total_ms, 5 * 60_000);
        assert_eq!(e.snapshot(0).timer_remaining_ms, 300_000);

        e.timer_set(0, 1, 30).unwrap();
        assert_eq!(e.timer_total_ms, 90_000);
        e.set_mode("timer");
        assert_eq!(e.snapshot(0).mode, "timer");

        e.timer_start(1_000);
        assert!(e.timer_running);
        assert!(e.snapshot(1_000).timer_started);
        assert_eq!(e.snapshot(1_000).timer_remaining_ms, 90_000);
        assert_eq!(e.snapshot(31_000).timer_remaining_ms, 60_000);

        e.timer_pause(31_000);
        assert!(!e.timer_running);
        assert!(e.snapshot(90_000).timer_started);
        assert_eq!(e.snapshot(90_000).timer_remaining_ms, 60_000);

        e.timer_toggle(50_000);
        assert!(e.timer_running);
        assert!(e.tick(109_999).is_empty());
        assert_eq!(e.snapshot(109_999).timer_remaining_ms, 1_000);

        let ev = e.tick(110_000);
        assert_eq!(ev, vec![TimerEvent::TimerDone]);
        assert!(!e.timer_running);
        assert!(!e.snapshot(110_000).timer_started);
        assert_eq!(e.snapshot(110_000).timer_remaining_ms, 0);

        // 归零后再点开始会恢复为设定时长
        e.timer_start(120_000);
        assert!(e.timer_running);
        assert_eq!(e.snapshot(120_000).timer_remaining_ms, 90_000);

        e.timer_reset();
        assert!(!e.timer_running);
        assert!(!e.snapshot(120_000).timer_started);
        assert_eq!(e.snapshot(120_000).timer_remaining_ms, 90_000);
        assert!(e.timer_set(0, 0, 0).is_err());
    }

    #[test]
    fn pomodoro_auto_cycle_and_finish() {
        let mut s = settings();
        s.pomodoro_work_min = 25;
        s.pomodoro_break_min = 5;
        s.pomodoro_rounds = 2;
        let mut e = TimerEngine::from_settings(&s);
        e.set_mode("pomodoro");
        assert_eq!(e.pomo_work_ms, 1_500_000);
        assert_eq!(e.pomo_break_ms, 300_000);
        assert_eq!(e.snapshot(0).pomo_round, 1);
        assert_eq!(e.snapshot(0).pomo_phase, "work");

        e.pomodoro_start(1_000);
        assert!(e.pomo_running);
        assert!(e.snapshot(1_001_000).pomo_started);
        assert_eq!(e.snapshot(1_001_000).pomo_remaining_ms, 500_000);

        // 第一轮工作结束 -> 自动休息
        let ev = e.tick(1_501_000);
        assert_eq!(ev, vec![TimerEvent::WorkDone { round: 1 }]);
        let snap = e.snapshot(1_501_000);
        assert_eq!(snap.pomo_phase, "break");
        assert_eq!(snap.pomo_round, 1);
        assert_eq!(snap.pomo_remaining_ms, 300_000);
        assert!(snap.pomo_running);

        // 休息结束 -> 自动第二轮工作
        let ev = e.tick(1_801_000);
        assert_eq!(ev, vec![TimerEvent::BreakDone { round: 2 }]);
        let snap = e.snapshot(1_801_000);
        assert_eq!(snap.pomo_phase, "work");
        assert_eq!(snap.pomo_round, 2);
        assert_eq!(snap.pomo_remaining_ms, 1_500_000);

        // 第二轮工作结束 -> 休息
        let ev = e.tick(3_301_000);
        assert_eq!(ev, vec![TimerEvent::WorkDone { round: 2 }]);
        assert_eq!(e.snapshot(3_301_000).pomo_phase, "break");

        // 最后一轮休息结束 -> 全部完成
        let ev = e.tick(3_601_000);
        assert_eq!(ev, vec![TimerEvent::PomodoroDone]);
        let snap = e.snapshot(3_601_000);
        assert!(!snap.pomo_running);
        assert!(!snap.pomo_started);
        assert!(snap.pomo_done);
        assert_eq!(snap.pomo_round, 1);
        assert_eq!(snap.pomo_phase, "work");
        assert_eq!(snap.pomo_remaining_ms, 1_500_000);

        // 再开始一轮会清掉完成标记
        e.pomodoro_start(4_000_000);
        assert!(!e.snapshot(4_000_000).pomo_done);
        assert!(e.snapshot(4_000_000).pomo_running);
    }

    #[test]
    fn pomodoro_pause_skip_reset() {
        let mut s = settings();
        s.pomodoro_rounds = 3;
        let mut e = TimerEngine::from_settings(&s);

        e.pomodoro_start(0);
        e.pomodoro_pause(60_000);
        assert!(!e.pomo_running);
        assert!(e.snapshot(500_000).pomo_started);
        assert_eq!(e.snapshot(500_000).pomo_remaining_ms, 1_440_000);

        // 跳过工作 -> 进入休息，保持暂停
        e.pomodoro_skip(500_000);
        let snap = e.snapshot(500_000);
        assert_eq!(snap.pomo_phase, "break");
        assert_eq!(snap.pomo_round, 1);
        assert_eq!(snap.pomo_remaining_ms, 300_000);
        assert!(!snap.pomo_running);
        assert!(!snap.pomo_started);

        // 跳过休息 -> 下一轮工作
        e.pomodoro_skip(500_000);
        let snap = e.snapshot(500_000);
        assert_eq!(snap.pomo_phase, "work");
        assert_eq!(snap.pomo_round, 2);
        assert_eq!(snap.pomo_remaining_ms, 1_500_000);

        // 运行中跳过工作 -> 休息继续跑
        e.pomodoro_start(600_000);
        e.pomodoro_skip(610_000);
        let snap = e.snapshot(610_000);
        assert_eq!(snap.pomo_phase, "break");
        assert!(snap.pomo_running);
        assert_eq!(snap.pomo_remaining_ms, 300_000);

        // 跳到最后一轮的休息
        e.pomodoro_skip(620_000); // 第 3 轮工作
        e.pomodoro_skip(630_000); // 第 3 轮休息
        assert_eq!(e.snapshot(630_000).pomo_round, 3);
        assert_eq!(e.snapshot(630_000).pomo_phase, "break");
        // 最后一轮休息被跳过 -> 回到初始状态
        e.pomodoro_skip(640_000);
        let snap = e.snapshot(640_000);
        assert!(!snap.pomo_running);
        assert_eq!(snap.pomo_round, 1);
        assert_eq!(snap.pomo_phase, "work");
        assert_eq!(snap.pomo_remaining_ms, 1_500_000);

        e.pomodoro_start(700_000);
        e.pomodoro_reset();
        let snap = e.snapshot(700_000);
        assert!(!snap.pomo_running);
        assert_eq!(snap.pomo_round, 1);
        assert_eq!(snap.pomo_remaining_ms, 1_500_000);
        assert!(!snap.pomo_done);
    }

    #[test]
    fn apply_settings_updates_idle_only() {
        let mut e = TimerEngine::from_settings(&settings());
        let mut s = settings();
        s.timer_h = 1;
        s.timer_m = 0;
        s.timer_s = 0;
        s.pomodoro_work_min = 40;
        s.pomodoro_break_min = 8;
        s.pomodoro_rounds = 3;
        e.apply_settings(&s);
        assert_eq!(e.timer_total_ms, 3_600_000);
        assert_eq!(e.timer_remaining_ms, 3_600_000);
        assert_eq!(e.pomo_work_ms, 2_400_000);
        assert_eq!(e.pomo_remaining_ms, 2_400_000);
        assert_eq!(e.pomo_rounds, 3);

        // 正在跑的计时器不被改掉
        e.timer_start(0);
        let mut s2 = s.clone();
        s2.timer_h = 0;
        s2.timer_m = 3;
        s2.timer_s = 0;
        e.apply_settings(&s2);
        assert_eq!(e.timer_total_ms, 180_000);
        assert!(e.timer_running);
        assert_eq!(e.snapshot(0).timer_remaining_ms, 3_600_000);

        // 轮数调小后当前轮回到 1
        e.pomodoro_start(0);
        e.pomodoro_skip(10);
        e.pomodoro_skip(20);
        e.pomodoro_skip(30); // 第 3 轮工作
        let mut s3 = s2.clone();
        s3.pomodoro_rounds = 1;
        e.apply_settings(&s3);
        assert_eq!(e.pomo_round, 1);
        assert!(!e.pomo_running);
    }

    #[test]
    fn sanitize_helpers() {
        assert_eq!(valid_mode("timer"), "timer");
        assert_eq!(valid_mode("bad"), "clock");
        assert_eq!(valid_style("minimal"), "minimal");
        assert_eq!(valid_style("x"), "card");
        assert_eq!(valid_widget_color("dark"), "dark");
        assert_eq!(valid_widget_color("x"), "paper");
        assert_eq!(timer_ms(1, 2, 3), 3_723_000);
        assert_eq!(timer_ms(200, 99, 99), 99 * 3_600_000 + 59 * 60_000 + 59_000);
    }
}
