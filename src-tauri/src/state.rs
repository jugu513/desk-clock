use crate::models::TimerSnapshot;
use crate::store::Store;
use crate::timer::TimerEngine;
use std::sync::atomic::AtomicBool;
use std::sync::Mutex;

pub struct AppState {
    pub store: Mutex<Store>,
    pub timer: Mutex<TimerEngine>,
    pub last_timer_emit: Mutex<Option<TimerSnapshot>>,
    pub quitting: AtomicBool,
    pub hotkey_errors: Mutex<Vec<String>>,
}

impl AppState {
    pub fn new(store: Store) -> Self {
        let timer = TimerEngine::from_settings(&store.settings);
        Self {
            store: Mutex::new(store),
            timer: Mutex::new(timer),
            last_timer_emit: Mutex::new(None),
            quitting: AtomicBool::new(false),
            hotkey_errors: Mutex::new(Vec::new()),
        }
    }
}
