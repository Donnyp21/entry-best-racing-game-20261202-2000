// All sound is synthesised with WebAudio — no audio files, no network. The
// engine is two detuned oscillators whose pitch follows speed; skids are
// filtered noise; the countdown and the lap chime are short beeps. Audio
// starts only after the player's first input, as browsers require.

export function createAudio() {
  let context = null;
  let engineOsc1 = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let skidFilter = null;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
    } catch {
      return false;
    }
    engineOsc1 = context.createOscillator();
    engineOsc1.type = 'sawtooth';
    engineOsc2 = context.createOscillator();
    engineOsc2.type = 'square';
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    const engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineOsc1.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(context.destination);
    engineOsc1.start();
    engineOsc2.start();

    const length = context.sampleRate;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    skidSource = context.createBufferSource();
    skidSource.buffer = buffer;
    skidSource.loop = true;
    skidFilter = context.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1100;
    skidGain = context.createGain();
    skidGain.gain.value = 0;
    skidSource.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(context.destination);
    skidSource.start();
    return true;
  }

  function beep(frequency, seconds, volume, when = 0) {
    if (!ensure()) return;
    const start = context.currentTime + when;
    const osc = context.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  return {
    /** Call on the first user gesture; also resumes a suspended context. */
    unlock() {
      if (!ensure()) return;
      if (context.state === 'suspended') context.resume().catch(() => {});
    },
    /** Continuous engine hum: speed 0..1, on-track or off. */
    engine(speedRatio, drifting, running) {
      if (!ensure() || !running) {
        if (engineGain) engineGain.gain.value = 0;
        if (skidGain) skidGain.gain.value = 0;
        return;
      }
      const rpm = 55 + speedRatio * 165;
      engineOsc1.frequency.setTargetAtTime(rpm, context.currentTime, 0.05);
      engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, context.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(0.045 + speedRatio * 0.05, context.currentTime, 0.08);
      skidGain.gain.setTargetAtTime(drifting ? 0.05 : 0, context.currentTime, 0.06);
    },
    countdownBeep() { beep(440, 0.12, 0.12); },
    goBeep() { beep(880, 0.3, 0.16); },
    lapChime() { beep(660, 0.12, 0.12); beep(990, 0.2, 0.12, 0.12); },
    finishFanfare() { beep(523, 0.15, 0.14); beep(659, 0.15, 0.14, 0.15); beep(784, 0.35, 0.16, 0.3); },
  };
}
