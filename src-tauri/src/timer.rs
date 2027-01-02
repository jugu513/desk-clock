use crate::models::{truncate_chars, valid_mode, Settings, TimerSnapshot, MAX_POMO_TASK_CHARS};
use serde::{Deserialize, Serialize};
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
    /// 当前阶段还剩 1 分钟
    PomoWarn { phase: String },
    /// 全部轮次完成
    PomodoroDone,
}

impl TimerEvent {
    pub fn kind(&self) -> &'static str {
        match self {
            TimerEvent::TimerDone => "timer_done",
            TimerEvent::WorkDone { .. } => "work_done",
            TimerEvent::BreakDone { .. } => "break_done",
            TimerEvent::PomoWarn { .. } => "pomo_warn",
            TimerEvent::PomodoroDone => "pomodoro_done",
        }
    }
}

fn default_session_mode() -> String {
    "clock".into()
}
fn default_session_phase() -> String {
    "work".into()
}

/// 落盘的会话状态：重启后据此恢复未完成的计时 / 番茄进度
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct SessionState {
    #[serde(default = "default_session_mode")]
    pub mode: String,
    #[serde(default)]
    pub timer_total_ms: u64,
    #[serde(default)]
    pub timer_remaining_ms: u64,
    #[serde(default)]
    pub timer_running: bool,
    #[serde(default)]
    pub timer_started: bool,
    #[serde(default)]
    pub timer_end_ms: Option<i64>,
    #[serde(default)]
    pub timer_countup: bool,
    #[serde(default)]
    pub pomo_work_ms: u64,
    #[serde(default)]
    pub pomo_break_ms: u64,
    #[serde(default)]
    pub pomo_rounds: u32,
    #[serde(default)]
    pub pomo_round: u32,
    #[serde(default = "default_session_phase")]
    pub pomo_phase: String,
    #[serde(default)]
    pub pomo_remaining_ms: u64,
    #[serde(default)]
    pub pomo_running: bool,
    #[serde(default)]
    pub pomo_started: bool,
    #[serde(default)]
    pub pomo_end_ms: Option<i64>,
    #[serde(default)]
    pub pomo_done: bool,
    #[serde(default)]
    pub pomo_task: String,
}

impl Default for SessionState {
    fn default() -> Self {
        Self {
            mode: "clock".into(),
            timer_total_ms: 0,
            timer_remaining_ms: 0,
            timer_running: false,
            timer_started: false,
            timer_end_ms: None,
            timer_countup: false,
            pomo_work_ms: 0,
            pomo_break_ms: 0,
            pomo_rounds: 0,
            pomo_round: 0,
            pomo_phase: "work".into(),
            pomo_remaining_ms: 0,
            pomo_running: false,
            pomo_started: false,
            pomo_end_ms: None,
            pomo_done: false,
            pomo_task: String::new(),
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
    pub timer_countup: bool,
    pub pomo_work_ms: u64,
    pub pomo_break_ms: u64,
    pub pomo_long_break_ms: u64,
    pub pomo_long_interval: u32,
    pub pomo_auto_next: bool,
    pub pomo_warn: bool,
    pomo_warned: bool,
    pub pomo_rounds: u32,
    pub pomo_round: u32,
    pub pomo_phase: String,
    pub pomo_remaining_ms: u64,
    pomo_end_ms: Option<i64>,
    pub pomo_running: bool,
    pub pomo_started: bool,
    pub pomo_done: bool,
    pub pomo_task: String,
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
            timer_countup: false,
            pomo_work_ms: 0,
            pomo_break_ms: 0,
            pomo_long_break_ms: 0,
            pomo_long_interval: 4,
            pomo_auto_next: true,
            pomo_warn: true,
            pomo_warned: false,
            pomo_rounds: 1,
            pomo_round: 1,
            pomo_phase: "work".into(),
            pomo_remaining_ms: 0,
            pomo_end_ms: None,
            pomo_running: false,
            pomo_started: false,
            pomo_done: false,
            pomo_task: String::new(),
        };
        e.apply_settings(s);
        e
    }

    /// 设置变化后同步时长。正在跑的计时不动；空闲且没改过时长的计时器跟随新默认值。
    pub fn apply_settings(&mut self, s: &Settings) {
        let work = s.pomodoro_work_min.clamp(1, 180) as u64 * 60_000;
        let brk = s.pomodoro_break_min.clamp(1, 60) as u64 * 60_000;
        let long_brk = s.pomodoro_long_break_min.clamp(1, 120) as u64 * 60_000;
        let long_interval = s.pomodoro_long_interval.min(12);
        let rounds = s.pomodoro_rounds.clamp(1, 12);
        let timer_total = timer_ms(s.timer_h, s.timer_m, s.timer_s).max(1000);

        let was_countup = self.timer_countup;
        if !self.timer_running && self.timer_remaining_ms == self.timer_total_ms {
            self.timer_remaining_ms = if s.timer_countup { 0 } else { timer_total };
        }
        self.timer_total_ms = timer_total;
        self.timer_countup = s.timer_countup;
        if was_countup != s.timer_countup && !self.timer_running {
            self.timer_started = false;
            self.timer_end_ms = None;
            self.timer_remaining_ms = if s.timer_countup { 0 } else { timer_total };
        }

        let old_phase = self.pomo_phase_ms();
        if !self.pomo_running && self.pomo_remaining_ms == old_phase {
            self.pomo_remaining_ms = if self.pomo_phase == "break" {
                if self.pomo_round > 0 && long_interval > 0 && self.pomo_round % long_interval == 0 {
                    long_brk
                } else {
                    brk
                }
            } else {
                work
            };
        }
        self.pomo_work_ms = work;
        self.pomo_break_ms = brk;
        self.pomo_long_break_ms = long_brk;
        self.pomo_long_interval = long_interval;
        self.pomo_auto_next = s.pomodoro_auto_next;
        self.pomo_warn = s.pomodoro_warn;
        self.pomo_rounds = rounds;
        self.pomo_task = truncate_chars(&s.pomo_task, MAX_POMO_TASK_CHARS);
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

    pub fn set_pomo_task(&mut self, task: &str) {
        self.pomo_task = truncate_chars(task, MAX_POMO_TASK_CHARS);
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

    /// 倒计时返回剩余毫秒；正计时返回已累计毫秒
    fn current_timer_remaining(&self, now: i64) -> u64 {
        if self.timer_running {
            if self.timer_countup {
                self.timer_end_ms.map(|s| (now - s).max(0) as u64).unwrap_or(self.timer_remaining_ms)
            } else {
                self.timer_end_ms.map(|e| (e - now).max(0) as u64).unwrap_or(0)
            }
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
        if self.timer_countup {
            self.timer_running = true;
            self.timer_started = true;
            self.timer_end_ms = Some(now - self.timer_remaining_ms as i64);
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
        self.timer_remaining_ms = if self.timer_countup { 0 } else { self.timer_total_ms };
    }

    /// 当前轮结束后是否进入长休息
    pub fn pomo_is_long_break(&self) -> bool {
        self.pomo_long_interval > 0
            && self.pomo_round > 0
            && self.pomo_round % self.pomo_long_interval == 0
    }

    fn pomo_break_for(&self, round: u32) -> u64 {
        if self.pomo_long_interval > 0 && round > 0 && round % self.pomo_long_interval == 0 {
            self.pomo_long_break_ms.max(self.pomo_break_ms)
        } else {
            self.pomo_break_ms
        }
    }

    fn pomo_phase_ms(&self) -> u64 {
        if self.pomo_phase == "break" {
            self.pomo_break_for(self.pomo_round)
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
            self.pomo_warned = false;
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
        self.pomo_warned = false;
    }

    pub fn pomodoro_skip(&mut self, now: i64) {
        if self.pomo_phase == "work" {
            self.pomo_phase = "break".into();
            self.pomo_remaining_ms = self.pomo_break_for(self.pomo_round);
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
        self.pomo_warned = false;
        if self.pomo_running {
            self.pomo_started = true;
            self.pomo_end_ms = Some(now + self.pomo_remaining_ms as i64);
        }
    }

    pub fn tick(&mut self, now: i64) -> Vec<TimerEvent> {
        let mut events = Vec::new();
        if !self.timer_countup && self.timer_running && self.current_timer_remaining(now) == 0 {
            self.timer_running = false;
            self.timer_started = false;
            self.timer_end_ms = None;
            self.timer_remaining_ms = 0;
            events.push(TimerEvent::TimerDone);
        }
        if self.pomo_running && self.current_pomo_remaining(now) == 0 {
            if self.pomo_phase == "work" {
                let round = self.pomo_round;
                let brk = self.pomo_break_for(round);
                self.pomo_phase = "break".into();
                self.pomo_remaining_ms = brk;
                self.pomo_warned = false;
                if self.pomo_auto_next {
                    self.pomo_end_ms = Some(now + brk as i64);
                    self.pomo_started = true;
                } else {
                    self.pomo_running = false;
                    self.pomo_end_ms = None;
                    self.pomo_started = false;
                }
                events.push(TimerEvent::WorkDone { round });
            } else if self.pomo_round >= self.pomo_rounds {
                self.pomo_running = false;
                self.pomo_end_ms = None;
                self.pomo_round = 1;
                self.pomo_phase = "work".into();
                self.pomo_remaining_ms = self.pomo_work_ms;
                self.pomo_started = false;
                self.pomo_done = true;
                self.pomo_warned = false;
                events.push(TimerEvent::PomodoroDone);
            } else {
                self.pomo_round += 1;
                self.pomo_phase = "work".into();
                self.pomo_remaining_ms = self.pomo_work_ms;
                self.pomo_warned = false;
                if self.pomo_auto_next {
                    self.pomo_end_ms = Some(now + self.pomo_work_ms as i64);
                    self.pomo_started = true;
                } else {
                    self.pomo_running = false;
                    self.pomo_end_ms = None;
                    self.pomo_started = false;
                }
                events.push(TimerEvent::BreakDone { round: self.pomo_round });
            }
        } else if self.pomo_running && self.pomo_warn && !self.pomo_warned {
            let rem = self.current_pomo_remaining(now);
            if self.pomo_phase_ms() > 60_000 && rem > 0 && rem <= 60_000 {
                self.pomo_warned = true;
                events.push(TimerEvent::PomoWarn { phase: self.pomo_phase.clone() });
            }
        }
        events
    }

    /// 导出当前会话状态，用于写 session.json
    pub fn session(&self) -> SessionState {
        SessionState {
            mode: self.mode.clone(),
            timer_total_ms: self.timer_total_ms,
            timer_remaining_ms: self.timer_remaining_ms,
            timer_running: self.timer_running,
            timer_started: self.timer_started,
            timer_end_ms: self.timer_end_ms,
            timer_countup: self.timer_countup,
            pomo_work_ms: self.pomo_work_ms,
            pomo_break_ms: self.pomo_break_ms,
            pomo_rounds: self.pomo_rounds,
            pomo_round: self.pomo_round,
            pomo_phase: self.pomo_phase.clone(),
            pomo_remaining_ms: self.pomo_remaining_ms,
            pomo_running: self.pomo_running,
            pomo_started: self.pomo_started,
            pomo_end_ms: self.pomo_end_ms,
            pomo_done: self.pomo_done,
            pomo_task: self.pomo_task.clone(),
        }
    }

    /// 当前阶段到点后的切换（不自动续跑，用于重启恢复时已过结束时间的场景）
    fn apply_pomo_phase_end(&mut self) -> TimerEvent {
        if self.pomo_phase == "work" {
            let round = self.pomo_round;
            self.pomo_phase = "break".into();
            self.pomo_remaining_ms = self.pomo_break_for(round);
            self.pomo_running = false;
            self.pomo_started = false;
            self.pomo_end_ms = None;
            self.pomo_done = false;
            TimerEvent::WorkDone { round }
        } else if self.pomo_round >= self.pomo_rounds {
            self.pomo_running = false;
            self.pomo_started = false;
            self.pomo_end_ms = None;
            self.pomo_round = 1;
            self.pomo_phase = "work".into();
            self.pomo_remaining_ms = self.pomo_work_ms;
            self.pomo_done = true;
            TimerEvent::PomodoroDone
        } else {
            self.pomo_round += 1;
            self.pomo_phase = "work".into();
            self.pomo_remaining_ms = self.pomo_work_ms;
            self.pomo_running = false;
            self.pomo_started = false;
            self.pomo_end_ms = None;
            self.pomo_done = false;
            TimerEvent::BreakDone { round: self.pomo_round }
        }
    }

    /// 从会话恢复。
    /// 运行中且结束时间未到：按剩余时间继续走；
    /// 运行中且结束时间已过：视为该阶段已结束，回到空闲并返回对应事件（用于通知 / 记统计）。
    pub fn restore(session: Option<&SessionState>, settings: &Settings, now: i64) -> (Self, Vec<TimerEvent>) {
        let mut e = TimerEngine::from_settings(settings);
        let mut events = Vec::new();
        let Some(s) = session else {
            return (e, events);
        };
        e.mode = valid_mode(&s.mode);
        if !s.pomo_task.is_empty() {
            e.pomo_task = truncate_chars(&s.pomo_task, MAX_POMO_TASK_CHARS);
        }

        e.timer_countup = e.timer_countup || s.timer_countup;
        // 计时器：只有开始过才恢复
        if s.timer_started || s.timer_running {
            let total = if s.timer_total_ms > 0 {
                s.timer_total_ms
            } else {
                e.timer_total_ms
            };
            e.timer_total_ms = total;
            let countup = s.timer_countup || e.timer_countup;
            e.timer_countup = countup;
            if countup {
                // 正计时：timer_end_ms 存开始时刻
                if s.timer_running {
                    let elapsed = s.timer_end_ms.map(|st| (now - st).max(0) as u64).unwrap_or(s.timer_remaining_ms);
                    e.timer_running = true;
                    e.timer_started = true;
                    e.timer_end_ms = Some(now - elapsed as i64);
                    e.timer_remaining_ms = elapsed;
                } else {
                    e.timer_remaining_ms = s.timer_remaining_ms;
                    e.timer_started = s.timer_started && s.timer_remaining_ms > 0;
                    e.timer_running = false;
                    e.timer_end_ms = None;
                }
            } else if s.timer_running {
                match s.timer_end_ms {
                    Some(end) if end > now => {
                        e.timer_running = true;
                        e.timer_started = true;
                        e.timer_end_ms = Some(end);
                        e.timer_remaining_ms = (end - now) as u64;
                    }
                    _ => {
                        e.timer_running = false;
                        e.timer_started = false;
                        e.timer_end_ms = None;
                        e.timer_remaining_ms = 0;
                        events.push(TimerEvent::TimerDone);
                    }
                }
            } else {
                let rem = s.timer_remaining_ms.min(total);
                e.timer_remaining_ms = rem;
                e.timer_started = rem > 0;
                e.timer_running = false;
                e.timer_end_ms = None;
            }
        }

        // 番茄钟：只有推进过（开始 / 换阶段 / 换轮 / 完成）才恢复
        let touched = s.pomo_started || s.pomo_running || s.pomo_done || s.pomo_round > 1 || s.pomo_phase == "break";
        if touched {
            e.pomo_round = s.pomo_round.clamp(1, e.pomo_rounds.max(1));
            e.pomo_phase = if s.pomo_phase == "break" { "break".into() } else { "work".into() };
            e.pomo_done = s.pomo_done;
            let phase_ms = e.pomo_phase_ms();
            if s.pomo_running {
                match s.pomo_end_ms {
                    Some(end) if end > now => {
                        e.pomo_running = true;
                        e.pomo_started = true;
                        e.pomo_end_ms = Some(end);
                        e.pomo_remaining_ms = (end - now) as u64;
                        e.pomo_done = false;
                    }
                    _ => {
                        e.pomo_done = false;
                        events.push(e.apply_pomo_phase_end());
                    }
                }
            } else if s.pomo_done {
                e.pomo_running = false;
                e.pomo_started = false;
                e.pomo_end_ms = None;
                e.pomo_remaining_ms = phase_ms;
            } else {
                let rem = if s.pomo_remaining_ms > 0 {
                    s.pomo_remaining_ms.min(phase_ms)
                } else {
                    phase_ms
                };
                e.pomo_remaining_ms = rem;
                e.pomo_started = s.pomo_started && rem > 0;
                e.pomo_running = false;
                e.pomo_end_ms = None;
            }
        }

        (e, events)
    }

    pub fn snapshot(&self, now: i64) -> TimerSnapshot {
        TimerSnapshot {
            mode: self.mode.clone(),
            timer_total_ms: self.timer_total_ms,
            timer_remaining_ms: ceil_sec(self.current_timer_remaining(now)),
            timer_running: self.timer_running,
            timer_started: self.timer_started,
            timer_countup: self.timer_countup,
            pomo_work_ms: self.pomo_work_ms,
            pomo_break_ms: self.pomo_break_ms,
            pomo_long_break_ms: self.pomo_long_break_ms,
            pomo_long_interval: self.pomo_long_interval,
            pomo_rounds: self.pomo_rounds,
            pomo_round: self.pomo_round,
            pomo_phase: self.pomo_phase.clone(),
            pomo_long_break: self.pomo_phase == "break" && self.pomo_is_long_break(),
            pomo_auto_next: self.pomo_auto_next,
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
    fn session_serialize_roundtrip() {
        let mut s = settings();
        s.pomo_task = "写周报".into();
        let mut e = TimerEngine::from_settings(&s);
        e.set_mode("pomodoro");
        e.timer_set(0, 3, 0).unwrap();
        e.timer_start(1_000);
        e.pomodoro_start(1_000);
        let session = e.session();
        assert_eq!(session.pomo_task, "写周报");
        assert!(session.timer_running && session.pomo_running);

        let json = serde_json::to_string(&session).unwrap();
        let back: SessionState = serde_json::from_str(&json).unwrap();
        assert_eq!(back, session);

        // 空对象也能解析，字段走默认值
        let empty: SessionState = serde_json::from_str("{}").unwrap();
        assert_eq!(empty.mode, "clock");
        assert!(!empty.timer_running);
        assert!(empty.pomo_end_ms.is_none());
    }

    #[test]
    fn restore_timer_running_and_expired() {
        let mut s = settings();
        s.mode = "timer".into();
        let mut e = TimerEngine::from_settings(&s);
        e.timer_set(0, 2, 0).unwrap();
        e.timer_start(10_000);
        let session = e.session();

        // 还没到点：继续跑，剩余时间按时间戳算
        let (restored, ev) = TimerEngine::restore(Some(&session), &s, 40_000);
        assert!(ev.is_empty());
        assert_eq!(restored.mode, "timer");
        assert!(restored.timer_running);
        assert!(restored.snapshot(40_000).timer_started);
        assert_eq!(restored.snapshot(40_000).timer_remaining_ms, 90_000);
        // 到点后正常触发结束
        let mut restored = restored;
        let ev = restored.tick(130_000);
        assert_eq!(ev, vec![TimerEvent::TimerDone]);

        // 结束时间已过：视为结束，回到空闲并发结束事件
        let (restored, ev) = TimerEngine::restore(Some(&session), &s, 200_000);
        assert_eq!(ev, vec![TimerEvent::TimerDone]);
        assert!(!restored.timer_running);
        assert!(!restored.snapshot(200_000).timer_started);
        assert_eq!(restored.snapshot(200_000).timer_remaining_ms, 0);
        assert_eq!(restored.timer_total_ms, 120_000);
    }

    #[test]
    fn restore_timer_paused_and_idle() {
        let s = settings();
        let mut e = TimerEngine::from_settings(&s);
        e.timer_set(0, 2, 0).unwrap();
        e.timer_start(0);
        e.timer_pause(30_000);
        let session = e.session();
        let (restored, ev) = TimerEngine::restore(Some(&session), &s, 999_000);
        assert!(ev.is_empty());
        assert!(!restored.timer_running);
        assert!(restored.snapshot(999_000).timer_started);
        assert_eq!(restored.snapshot(999_000).timer_remaining_ms, 90_000);

        // 没开始过的计时器保持设置里的默认时长
        let fresh = TimerEngine::from_settings(&s);
        let (restored, ev) = TimerEngine::restore(Some(&fresh.session()), &s, 0);
        assert!(ev.is_empty());
        assert!(!restored.timer_running && !restored.timer_started);
        assert_eq!(restored.timer_total_ms, 300_000);
        assert_eq!(restored.timer_remaining_ms, 300_000);

        // 没有会话文件
        let (restored, ev) = TimerEngine::restore(None, &s, 0);
        assert!(ev.is_empty());
        assert_eq!(restored.mode, "clock");
        assert_eq!(restored.timer_remaining_ms, 300_000);
    }

    #[test]
    fn restore_pomodoro_running_and_expired() {
        let mut s = settings();
        s.pomodoro_work_min = 25;
        s.pomodoro_break_min = 5;
        s.pomodoro_rounds = 2;
        s.mode = "pomodoro".into();
        s.pomo_task = "写文档".into();
        let mut e = TimerEngine::from_settings(&s);
        e.pomodoro_start(1_000);
        let session = e.session();

        // 工作中且还没到点：继续走
        let (mut restored, ev) = TimerEngine::restore(Some(&session), &s, 61_000);
        assert!(ev.is_empty());
        assert!(restored.pomo_running);
        assert_eq!(restored.pomo_task, "写文档");
        assert_eq!(restored.snapshot(61_000).pomo_remaining_ms, 1_440_000);
        let ev = restored.tick(1_501_000);
        assert_eq!(ev, vec![TimerEvent::WorkDone { round: 1 }]);

        // 工作阶段在关闭期间到点：切到休息、不自动跑，并给出工作结束事件
        let (restored, ev) = TimerEngine::restore(Some(&session), &s, 2_000_000);
        assert_eq!(ev, vec![TimerEvent::WorkDone { round: 1 }]);
        let snap = restored.snapshot(2_000_000);
        assert!(!snap.pomo_running);
        assert!(!snap.pomo_started);
        assert_eq!(snap.pomo_phase, "break");
        assert_eq!(snap.pomo_round, 1);
        assert_eq!(snap.pomo_remaining_ms, 300_000);
    }

    #[test]
    fn restore_pomodoro_expired_break_and_done() {
        let mut s = settings();
        s.pomodoro_work_min = 25;
        s.pomodoro_break_min = 5;
        s.pomodoro_rounds = 2;
        let mut e = TimerEngine::from_settings(&s);

        // 第 1 轮工作结束后进入休息，休息期间关闭
        e.pomodoro_start(1_000);
        e.tick(1_501_000);
        let session = e.session();
        // 休息到点后才重启：进入第 2 轮工作，不自动跑
        let (restored, ev) = TimerEngine::restore(Some(&session), &s, 1_900_000);
        assert_eq!(ev, vec![TimerEvent::BreakDone { round: 2 }]);
        let snap = restored.snapshot(1_900_000);
        assert_eq!(snap.pomo_round, 2);
        assert_eq!(snap.pomo_phase, "work");
        assert!(!snap.pomo_running);
        assert_eq!(snap.pomo_remaining_ms, 1_500_000);

        // 最后一轮休息期间关闭，到点后才重启：全部完成
        let mut e2 = TimerEngine::from_settings(&s);
        e2.pomodoro_start(1_000);
        e2.tick(1_501_000);
        e2.tick(1_801_000); // 第 2 轮工作
        e2.tick(3_301_000); // 第 2 轮休息
        let session = e2.session();
        let (restored, ev) = TimerEngine::restore(Some(&session), &s, 4_000_000);
        assert_eq!(ev, vec![TimerEvent::PomodoroDone]);
        let snap = restored.snapshot(4_000_000);
        assert!(snap.pomo_done);
        assert!(!snap.pomo_running);
        assert_eq!(snap.pomo_round, 1);
        assert_eq!(snap.pomo_phase, "work");
        assert_eq!(snap.pomo_remaining_ms, 1_500_000);
    }

    #[test]
    fn restore_pomodoro_paused() {
        let mut s = settings();
        s.pomodoro_rounds = 3;
        let mut e = TimerEngine::from_settings(&s);
        e.pomodoro_start(0);
        e.pomodoro_skip(10_000); // 第 1 轮休息
        e.pomodoro_pause(10_000);
        let session = e.session();
        let (restored, ev) = TimerEngine::restore(Some(&session), &s, 500_000);
        assert!(ev.is_empty());
        let snap = restored.snapshot(500_000);
        assert_eq!(snap.pomo_phase, "break");
        assert_eq!(snap.pomo_round, 1);
        assert!(!snap.pomo_running);
        assert!(snap.pomo_started);
        assert_eq!(snap.pomo_remaining_ms, 300_000);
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
    #[test]
    fn pomodoro_long_break_and_auto_next_off() {
        let mut s = settings();
        s.pomodoro_work_min = 1;
        s.pomodoro_break_min = 1;
        s.pomodoro_long_break_min = 3;
        s.pomodoro_long_interval = 2;
        s.pomodoro_rounds = 3;
        let mut e = TimerEngine::from_settings(&s);
        e.pomodoro_start(0);
        assert_eq!(e.tick(60_000), vec![TimerEvent::WorkDone { round: 1 }]);
        assert_eq!(e.pomo_remaining_ms, 60_000);
        assert!(!e.snapshot(60_000).pomo_long_break);
        assert_eq!(e.tick(120_000), vec![TimerEvent::BreakDone { round: 2 }]);
        assert_eq!(e.tick(180_000), vec![TimerEvent::WorkDone { round: 2 }]);
        assert!(e.snapshot(180_000).pomo_long_break);
        assert_eq!(e.pomo_remaining_ms, 180_000);

        // 关掉自动进入下一阶段：阶段结束停住，等手动开始
        let mut s2 = s.clone();
        s2.pomodoro_auto_next = false;
        s2.pomodoro_long_interval = 0;
        s2.pomodoro_rounds = 2;
        let mut e2 = TimerEngine::from_settings(&s2);
        e2.pomodoro_start(0);
        assert_eq!(e2.tick(60_000), vec![TimerEvent::WorkDone { round: 1 }]);
        assert!(!e2.pomo_running);
        assert_eq!(e2.pomo_phase, "break");
        assert_eq!(e2.snapshot(120_000).pomo_remaining_ms, 60_000);
        e2.pomodoro_start(120_000);
        assert_eq!(e2.tick(180_000), vec![TimerEvent::BreakDone { round: 2 }]);
        assert!(!e2.pomo_running);
        assert_eq!(e2.pomo_phase, "work");
        assert_eq!(e2.snapshot(180_000).pomo_remaining_ms, 60_000);
    }

    #[test]
    fn pomodoro_warn_one_minute_before_end() {
        let mut s = settings();
        s.pomodoro_work_min = 25;
        s.pomodoro_warn = true;
        let mut e = TimerEngine::from_settings(&s);
        e.pomodoro_start(0);
        assert!(e.tick(60_000).is_empty());
        assert_eq!(e.tick(24 * 60_000), vec![TimerEvent::PomoWarn { phase: "work".into() }]);
        assert!(e.tick(24 * 60_000 + 500).is_empty());
        assert!(e.tick(25 * 60_000).contains(&TimerEvent::WorkDone { round: 1 }));

        let mut off = s.clone();
        off.pomodoro_warn = false;
        let mut e2 = TimerEngine::from_settings(&off);
        e2.pomodoro_start(0);
        assert!(e2.tick(24 * 60_000).is_empty());
    }

    #[test]
    fn timer_countup_counts_up_and_never_finishes() {
        let mut s = settings();
        s.timer_countup = true;
        let mut e = TimerEngine::from_settings(&s);
        assert_eq!(e.snapshot(0).timer_remaining_ms, 0);
        assert!(e.snapshot(0).timer_countup);
        e.timer_start(1_000);
        assert_eq!(e.snapshot(1_000).timer_remaining_ms, 0);
        assert_eq!(e.snapshot(5_000).timer_remaining_ms, 4_000);
        assert!(e.tick(10 * 60_000).is_empty());
        assert!(e.timer_running);
        e.timer_pause(6_000);
        assert_eq!(e.snapshot(9_000).timer_remaining_ms, 5_000);
        e.timer_reset();
        assert_eq!(e.snapshot(9_000).timer_remaining_ms, 0);
        assert!(!e.timer_started);
    }

    #[test]
    fn countup_session_restores_elapsed_and_active_countdowns() {
        use crate::models::{active_countdowns, Countdown};
        let mut s = settings();
        s.timer_countup = true;
        let mut e = TimerEngine::from_settings(&s);
        e.timer_start(10_000);
        let sess = e.session();
        assert!(sess.timer_countup);
        let (restored, events) = TimerEngine::restore(Some(&sess), &s, 25_000);
        assert!(events.is_empty());
        assert_eq!(restored.snapshot(25_000).timer_remaining_ms, 15_000);
        assert!(restored.timer_running);

        let mut c = settings();
        c.countdown = Countdown { enabled: true, label: "发版".into(), date: "2027-02-05".into(), yearly: false };
        assert_eq!(active_countdowns(&c).len(), 1);
        c.countdowns = vec![
            Countdown { enabled: false, label: "关闭".into(), date: "2027-03-01".into(), yearly: false },
            Countdown { enabled: true, label: "生日".into(), date: "2027-03-01".into(), yearly: true },
        ];
        let list = active_countdowns(&c);
        assert_eq!(list.len(), 1);
        assert!(list[0].yearly);
    }

}
