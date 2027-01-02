import { api } from "./api";

let ctx: AudioContext | null = null;
let volume = 0.7;
let customPath = "";
let customBuffer: AudioBuffer | null = null;
let loading = "";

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

/** 音量 0-100，默认 70 */
export function setVolume(percent: number): void {
  const v = Number.isFinite(percent) ? percent : 70;
  volume = Math.min(100, Math.max(0, v)) / 100;
}

export function getVolume(): number {
  return Math.round(volume * 100);
}

async function fetchBuffer(path: string): Promise<AudioBuffer | null> {
  try {
    const dataUrl = await api.readSoundFile(path);
    const res = await fetch(dataUrl);
    const raw = await res.arrayBuffer();
    const ac = getCtx();
    if (!ac) return null;
    return await ac.decodeAudioData(raw);
  } catch (e) {
    console.warn("自定义提示音加载失败", e);
    return null;
  }
}

/** 设置里的 sound_file 变了就重新读取并缓存；空串 = 用默认合成提示音 */
export async function configureSound(soundFile: string): Promise<void> {
  const path = (soundFile || "").trim();
  if (path === customPath) return;
  customPath = path;
  customBuffer = null;
  if (!path) return;
  loading = path;
  const buf = await fetchBuffer(path);
  if (loading === path) loading = "";
  if (customPath === path && buf) customBuffer = buf;
}

function tone(freq: number, start: number, duration: number, gain = 0.18, type: OscillatorType = "sine"): void {
  if (volume <= 0) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    const peak = Math.max(0.0001, gain * volume);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime + start);
    amp.gain.setValueAtTime(0.0001, ac.currentTime + start);
    amp.gain.exponentialRampToValueAtTime(peak, ac.currentTime + start + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + start + duration);
    osc.connect(amp);
    amp.connect(ac.destination);
    osc.start(ac.currentTime + start);
    osc.stop(ac.currentTime + start + duration + 0.05);
  } catch {
    /* 没有音频设备时忽略 */
  }
}

function playCustom(buf: AudioBuffer): void {
  if (volume <= 0) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    const src = ac.createBufferSource();
    src.buffer = buf;
    const amp = ac.createGain();
    amp.gain.setValueAtTime(Math.max(0.0001, volume), ac.currentTime);
    src.connect(amp);
    amp.connect(ac.destination);
    src.start();
  } catch {
    /* 忽略 */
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

/** 整点报时：短促两声，不做语音 */
export function playChime(): void {
  tone(659, 0, 0.16, 0.12);
  tone(880, 0.2, 0.28, 0.1);
}

export function playForEvent(kind: string): void {
  if (volume <= 0) return;
  if (customBuffer) {
    playCustom(customBuffer);
    return;
  }
  if (kind === "timer_done") playTimerDone();
  else if (kind === "work_done") playWorkDone();
  else if (kind === "break_done") playBreakDone();
  else if (kind === "pomodoro_done") playPomodoroDone();
}

/** 试听：按当前音量和自定义提示音播放一次，不等 decode 失败就退回默认音 */
export async function previewSound(kind: string, soundFile: string, volumePercent: number): Promise<void> {
  setVolume(volumePercent);
  const path = (soundFile || "").trim();
  if (path !== customPath || (!customBuffer && path)) {
    customPath = path;
    customBuffer = null;
    if (path) {
      loading = path;
      const buf = await fetchBuffer(path);
      if (loading === path) loading = "";
      if (customPath === path && buf) customBuffer = buf;
    }
  }
  playForEvent(kind);
}
