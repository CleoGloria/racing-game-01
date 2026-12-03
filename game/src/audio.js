// Sound, synthesised with WebAudio — no audio files, nothing to load. A sawtooth engine
// whose pitch follows the player's speed, filtered noise for a skid, a beep for each
// countdown light and a chime for a lap. Created on the first user gesture, so a browser
// never blocks it; M mutes it.

export function createAudio() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let engineFilter = null;
  let noise = null;
  let noiseGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 60;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 500;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engine.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engine.start();
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 900;
      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, when, dur, vol) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, ctx.currentTime + when);
    gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + when + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + dur + 0.05);
  }

  return {
    /** Call from any user gesture: unlocks the context. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    /** Engine hum follows speed (0..1 of top speed); skid is 0..1 while drifting. */
    update(speedRatio, skidding, racing) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const target = racing ? 0.05 + speedRatio * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, t, 0.08);
      engine.frequency.setTargetAtTime(55 + speedRatio * 165, t, 0.06);
      engineFilter.frequency.setTargetAtTime(400 + speedRatio * 1400, t, 0.1);
      noiseGain.gain.setTargetAtTime(skidding ? 0.06 : 0, t, 0.05);
    },
    beep,
    countdown() {
      beep(440, 0, 0.12, 0.2);
      beep(440, 0.33, 0.12, 0.2);
      beep(440, 0.66, 0.12, 0.2);
      beep(880, 1, 0.35, 0.25);
    },
    lap() {
      beep(660, 0, 0.12, 0.18);
      beep(990, 0.12, 0.25, 0.18);
    },
    finish() {
      beep(523, 0, 0.15, 0.2);
      beep(659, 0.15, 0.15, 0.2);
      beep(784, 0.3, 0.4, 0.22);
    },
    toggleMute() {
      muted = !muted;
      if (ctx) {
        engineGain.gain.value = 0;
        noiseGain.gain.value = 0;
      }
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
