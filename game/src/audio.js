// Sound, all synthesised with WebAudio — no audio files. Two detuned
// oscillators make the engine (pitch follows speed), filtered noise makes
// the skid, and short beeps cover the countdown, laps and the finish.
// Browsers keep audio locked until a user gesture: unlock() is called on
// the first key or click, and everything stays silent before that.

import { EV_BEEP, EV_FINISH, EV_GO, EV_HIT, EV_LAP } from './world.js';

export function makeAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let muted = false;

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc2 = ctx.createOscillator();
    engineGain = ctx.createGain();
    engineOsc.type = 'sawtooth';
    engineOsc2.type = 'square';
    engineGain.gain.value = 0;
    engineOsc.connect(engineGain);
    engineOsc2.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    // Skid: looped noise through a band-pass, gain driven by the drift state.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    skidSrc = ctx.createBufferSource();
    skidSrc.buffer = buffer;
    skidSrc.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 1.4;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSrc.connect(band);
    band.connect(skidGain);
    skidGain.connect(ctx.destination);
    skidSrc.start();
  }

  function beep(freq, dur, delay, type, vol) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol || 0.12, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function thud() {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t0);
    osc.frequency.exponentialRampToValueAtTime(38, t0 + 0.16);
    gain.gain.setValueAtTime(0.22, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.2);
  }

  /** Per-frame sound: engine + skid follow the world; events fire one-shots. */
  function frame(state, events) {
    if (!ctx) return;
    const me = state.player;
    const speed = Math.hypot(me.vx, me.vy);
    const share = Math.min(1, speed / 540);
    if (engineOsc) {
      const base = muted ? 0 : 42 + share * 118;
      engineOsc.frequency.value = base;
      engineOsc2.frequency.value = base * 1.5 + 3;
      engineGain.gain.value = muted ? 0 : 0.028 + share * 0.03;
    }
    if (skidGain) {
      skidGain.gain.value = !muted && me.drifting ? 0.05 + Math.abs(me.slip) * 0.05 : 0;
    }
    if (events & EV_BEEP) beep(440, 0.14, 0, 'square', 0.1);
    if (events & EV_GO) beep(880, 0.34, 0, 'square', 0.12);
    if (events & EV_LAP) { beep(660, 0.1, 0, 'sine', 0.1); beep(990, 0.16, 0.1, 'sine', 0.1); }
    if (events & EV_HIT) thud();
    if (events & EV_FINISH) {
      beep(523, 0.14, 0, 'triangle', 0.12);
      beep(659, 0.14, 0.13, 'triangle', 0.12);
      beep(784, 0.3, 0.26, 'triangle', 0.12);
    }
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  return { unlock, frame, toggleMute };
}
