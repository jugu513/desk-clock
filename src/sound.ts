let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  try {
    if (!ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

/** 首次点击 / 按键时唤醒音频上下文，避免浏览器自动播放限制。 */
export function unlockAudio(): void {
  getCtx();
}

function tone(freq: number, start: number, duration: number, gain = 0.18, type: OscillatorType = "sine"): void {
  const ac = getCtx();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime + start);
    amp.gain.setValueAtTime(0.0001, ac.currentTime + start);
    amp.gain.exponentialRampToValueAtTime(gain, ac.currentTime + start + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + start + duration);
    osc.connect(amp);
    amp.connect(ac.destination);
    osc.start(ac.currentTime + start);
    osc.stop(ac.currentTime + start + duration + 0.05);
  } catch {
    /* 没有音频设备时忽略 */
  }
}

/** 计时器结束：三声短提示。 */
export function playTimerDone(): void {
  tone(880, 0, 0.22, 0.2);
  tone(880, 0.3, 0.22, 0.2);
  tone(880, 0.6, 0.34, 0.22);
}

/** 工作结束、进入休息：下行两声。 */
export function playWorkDone(): void {
  tone(784, 0, 0.24, 0.18);
  tone(587, 0.26, 0.4, 0.18);
}

/** 休息结束、继续工作：上行两声。 */
export function playBreakDone(): void {
  tone(587, 0, 0.24, 0.18);
  tone(784, 0.26, 0.4, 0.18);
}

/** 全部轮次完成：四声上行。 */
export function playPomodoroDone(): void {
  tone(523, 0, 0.2, 0.18);
  tone(659, 0.22, 0.2, 0.18);
  tone(784, 0.44, 0.2, 0.18);
  tone(1047, 0.66, 0.45, 0.2);
}

export function playForEvent(kind: string): void {
  if (kind === "timer_done") playTimerDone();
  else if (kind === "work_done") playWorkDone();
  else if (kind === "break_done") playBreakDone();
  else if (kind === "pomodoro_done") playPomodoroDone();
}
