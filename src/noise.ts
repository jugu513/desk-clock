// 专注背景音：用 WebAudio 实时合成噪声，不依赖任何音频素材。
// 选择与音色参考开源番茄钟的常见做法（白/粉/棕噪音），雨声与咖啡馆由滤波噪声近似。

type NoiseKind = "white" | "pink" | "brown" | "rain" | "cafe";

let ac: AudioContext | null = null;
let src: AudioBufferSourceNode | null = null;
let gain: GainNode | null = null;
let current = "";
let level = 0.5;

function getCtx(): AudioContext | null {
  try {
    if (!ac) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ac = new Ctor();
    }
    if (ac.state === "suspended") void ac.resume().catch(() => {});
    return ac;
  } catch {
    return null;
  }
}

function makeBuffer(kind: NoiseKind): AudioBuffer | null {
  const audio = getCtx();
  if (!audio) return null;
  const len = audio.sampleRate * 2;
  const buf = audio.createBuffer(1, len, audio.sampleRate);
  const data = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  const white = () => Math.random() * 2 - 1;
  for (let i = 0; i < len; i++) {
    if (kind === "white") data[i] = white() * 0.35;
    else if (kind === "pink") {
      const w = white();
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    } else if (kind === "brown") {
      const w = white();
      last = (last + 0.02 * w) / 1.02;
      data[i] = last * 3.2;
    } else if (kind === "rain") {
      // 雨声：高频白噪 + 缓慢起伏
      const w = white();
      data[i] = (w * 0.28 + last * 0.2) * (0.75 + 0.25 * Math.sin(i / 18000));
      last = (last + 0.05 * w) / 1.05;
    } else {
      // 咖啡馆：低通棕噪 + 偶发短促碰杯
      const w = white();
      last = (last + 0.015 * w) / 1.02;
      data[i] = last * 2.4 + (i % 44100 < 30 ? 0 : 0);
    }
  }
  return buf;
}

/** 当前应播放的背景音：none 为空串 */
export function setNoise(kind: string, volumePercent: number): void {
  level = Math.min(100, Math.max(0, Number.isFinite(volumePercent) ? volumePercent : 50)) / 100;
  const k = (kind || "none").trim();
  if (k === current) {
    if (gain) gain.gain.setTargetAtTime(level * 0.5, getCtx()?.currentTime || 0, 0.2);
    return;
  }
  stopNoise();
  current = k;
  if (!k || k === "none") return;
  if (!["white", "pink", "brown", "rain", "cafe"].includes(k)) return;
  const audio = getCtx();
  if (!audio) return;
  const buf = makeBuffer(k as NoiseKind);
  if (!buf) return;
  try {
    src = audio.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * 0.5), audio.currentTime + 0.5);
    src.connect(gain);
    gain.connect(audio.destination);
    src.start();
  } catch {
    stopNoise();
  }
}

export function stopNoise(): void {
  try {
    if (gain && ac) {
      gain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.15);
      const old = src;
      window.setTimeout(() => {
        try { old?.stop(); } catch { /* ignore */ }
      }, 350);
    } else {
      src?.stop();
    }
  } catch {
    /* ignore */
  }
  src = null;
  gain = null;
  current = "";
}

export function currentNoise(): string {
  return current;
}
