import { saved } from './storage.svelte.ts';

// Zvuky sa skladajú priamo v prehliadači, netreba žiadne súbory.
let ctx: AudioContext | null = null;

function tone(freq: number, at: number, length: number, type: OscillatorType, volume: number, to = freq) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

const sounds = {
  clash() {
    tone(180, 0, 0.7, 'sawtooth', 0.22, 38);
    tone(90, 0, 0.9, 'sine', 0.4, 30);
    tone(1400, 0, 0.12, 'square', 0.06, 300);
  },
  question() {
    tone(420, 0, 0.12, 'triangle', 0.14);
    tone(630, 0.09, 0.2, 'triangle', 0.14);
  },
  turn0() {
    tone(300, 0, 0.16, 'triangle', 0.16);
    tone(400, 0.1, 0.22, 'triangle', 0.16);
  },
  turn1() {
    tone(450, 0, 0.16, 'triangle', 0.16);
    tone(600, 0.1, 0.22, 'triangle', 0.16);
  },
  choose() {
    tone(520, 0, 0.09, 'square', 0.07);
    tone(780, 0.07, 0.13, 'square', 0.07);
  },
  bet() {
    [392, 523, 784].forEach((f, i) => tone(f, i * 0.09, 0.18, 'square', 0.07));
    tone(110, 0.3, 0.4, 'sine', 0.35, 70);
  },
  steal() {
    tone(240, 0, 0.18, 'sawtooth', 0.1);
    tone(360, 0.14, 0.3, 'sawtooth', 0.1, 480);
  },
  chat() {
    tone(660, 0, 0.08, 'sine', 0.12);
    tone(990, 0.07, 0.14, 'sine', 0.12);
  },
  tick() {
    tone(900, 0, 0.06, 'square', 0.06);
  },
  lock() {
    [0, 0.42, 0.84].forEach((at) => tone(72, at, 0.24, 'sine', 0.45, 48));
  },
  right() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.32, 'triangle', 0.18));
  },
  wrong() {
    tone(210, 0, 0.45, 'sawtooth', 0.13, 95);
  },
  win() {
    [523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.42, 'triangle', 0.2));
  },
};

export function play(name: keyof typeof sounds) {
  if (!saved.sound) return;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  sounds[name]();
}
