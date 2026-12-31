use crate::models::TimerSnapshot;
use crate::store::Store;
use crate::timer::{self, SessionState, TimerEngine, TimerEvent};
use std::sync::atomic::AtomicBool;
use std::sync::Mutex;

pub struct AppState {
    pub store: Mutex<Store>,
    pub timer: Mutex<TimerEngine>,
    pub last_timer_emit: Mutex<Option<TimerSnapshot>>,
    pub last_session: Mutex<Option<SessionState>>,
    /// 启动恢复时产生的事件（已到点的计时 / 番茄），等窗口就绪后再通知
    pub pending_events: Mutex<Vec<TimerEvent>>,
    pub quitting: AtomicBool,
    pub hotkey_errors: Mutex<Vec<String>>,
}

impl AppState {
    pub fn new(store: Store) -> Self {
        let session = store.load_session();
        let (timer, events) = TimerEngine::restore(session.as_ref(), &store.settings, timer::now_ms());
        let last_session = Some(timer.session());
        Self {
            store: Mutex::new(store),
            timer: Mutex::new(timer),
            last_timer_emit: Mutex::new(None),
            last_session: Mutex::new(last_session),
            pending_events: Mutex::new(events),
            quitting: AtomicBool::new(false),
            hotkey_errors: Mutex::new(Vec::new()),
        }
    }
}
