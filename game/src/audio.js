// Pure procedural Web Audio sound & adaptive ambient space soundtrack (zero external files, zero network calls).

const MOODS = {
  sector0: {
    // Inner Cradle: serene Cmaj9 -> Fmaj7#11 -> Am9 -> G6 Lydian wonder
    chords: [
      [130.81, 196.0, 246.94, 293.66],
      [174.61, 220.0, 261.63, 329.63],
      [110.0, 164.81, 246.94, 293.66],
      [146.83, 196.0, 246.94, 329.63],
    ],
    scale: [523.25, 587.33, 659.25, 739.99, 783.99, 987.77, 1046.5],
    pattern: [0, 3, -1, 4, 2, -1, 5, 1],
    stepMs: 420,
  },
  sector1: {
    // Amber Belt: warm D Dorian frontier (Dm9 -> Gm7 -> Bbmaj7 -> A7sus4)
    chords: [
      [146.83, 220.0, 261.63, 329.63],
      [196.0, 233.08, 293.66, 349.23],
      [116.54, 174.61, 220.0, 293.66],
      [110.0, 164.81, 220.0, 293.66],
    ],
    scale: [440.0, 523.25, 587.33, 659.25, 698.46, 880.0, 1046.5],
    pattern: [0, -1, 2, 4, -1, 3, 5, 1],
    stepMs: 390,
  },
  sector2: {
    // Abyssal Veil: deep cosmic pulsar mystery (Em9 -> Cmaj7 -> F#m7b5 -> Bsus4)
    chords: [
      [164.81, 246.94, 293.66, 369.99],
      [130.81, 196.0, 246.94, 329.63],
      [185.0, 220.0, 261.63, 329.63],
      [123.47, 185.0, 246.94, 329.63],
    ],
    scale: [493.88, 587.33, 659.25, 739.99, 783.99, 987.77, 1174.66],
    pattern: [0, 4, 2, -1, 5, 3, -1, 6],
    stepMs: 360,
  },
  surface: {
    // Planetary Rover: intimate crystalline surface expedition pulse
    chords: [
      [146.83, 220.0, 293.66, 369.99],
      [130.81, 196.0, 261.63, 329.63],
      [110.0, 164.81, 220.0, 293.66],
      [164.81, 246.94, 293.66, 369.99],
    ],
    scale: [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66],
    pattern: [0, 2, -1, 4, 3, -1, 5, 2],
    stepMs: 340,
  },
};

export function createAudio() {
  let ctx = null;
  let muted = false;
  let thrustGain = null;
  let musicGain = null;
  let musicBus = null;
  let currentMoodKey = 'sector0';
  let seqTimer = null;
  let stepIndex = 0;

  function ensure() {
    if (muted) return null;
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!seqTimer) startSequencer();
      return ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();

      // Low-pass thruster rumble bus
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const thrustFilter = ctx.createBiquadFilter();
      thrustFilter.type = 'lowpass';
      thrustFilter.frequency.value = 180;
      thrustGain = ctx.createGain();
      thrustGain.gain.value = 0;
      src.connect(thrustFilter);
      thrustFilter.connect(thrustGain);
      thrustGain.connect(ctx.destination);
      src.start();

      // Atmospheric music bus with warm low-pass & subtle cosmic delay echo
      musicGain = ctx.createGain();
      musicGain.gain.value = 0.24;
      musicGain.connect(ctx.destination);

      musicBus = ctx.createBiquadFilter();
      musicBus.type = 'lowpass';
      musicBus.frequency.value = 1950;
      musicBus.connect(musicGain);

      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = 0.36;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.28;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 1400;
      musicBus.connect(delay);
      delay.connect(damp);
      damp.connect(feedback);
      feedback.connect(delay);
      damp.connect(musicGain);

      startSequencer();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function playPadChord(chord, durSec) {
    if (!ctx || !musicBus || muted) return;
    const now = ctx.currentTime;

    // Warm sub-bass root
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(chord[0] * 0.5, now);
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.085, now + 0.55);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
    sub.connect(sg);
    sg.connect(musicBus);
    sub.start(now);
    sub.stop(now + durSec + 0.05);

    // Detuned ambient pad voices
    for (let i = 0; i < chord.length; i += 1) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(chord[i], now);
      osc.detune.setValueAtTime((i - 1.5) * 3.5, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.032, now + 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
      osc.connect(g);
      g.connect(musicBus);
      osc.start(now);
      osc.stop(now + durSec + 0.05);
    }
  }

  function playChime(freq, durSec = 0.72) {
    if (!ctx || !musicBus || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.036, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
    osc.connect(g);
    g.connect(musicBus);
    osc.start(now);
    osc.stop(now + durSec + 0.04);
  }

  function tickMusic() {
    if (!ctx || muted) {
      seqTimer = null;
      return;
    }
    const mood = MOODS[currentMoodKey] || MOODS.sector0;
    const localStep = stepIndex % 8;
    const chordIdx = Math.floor(stepIndex / 8) % mood.chords.length;

    if (localStep === 0) {
      playPadChord(mood.chords[chordIdx], (mood.stepMs * 8) / 1000 + 0.35);
    }
    const noteSlot = mood.pattern[localStep];
    if (noteSlot >= 0) {
      const freq = mood.scale[(noteSlot + chordIdx) % mood.scale.length];
      playChime(freq, 0.75);
    }

    stepIndex += 1;
    seqTimer = window.setTimeout(tickMusic, mood.stepMs);
  }

  function startSequencer() {
    if (seqTimer || !ctx || muted) return;
    tickMusic();
  }

  function tone(freq, endFreq, duration, type = 'sine', vol = 0.08, delay = 0) {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  return {
    unlock() {
      ensure();
    },
    setContext(screen, sectorIndex) {
      const next = screen === 'surface' ? 'surface' : `sector${Math.max(0, Math.min(2, sectorIndex || 0))}`;
      if (next !== currentMoodKey) currentMoodKey = next;
    },
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (ctx) {
        if (thrustGain) thrustGain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
        if (musicGain) musicGain.gain.setTargetAtTime(muted ? 0 : 0.24, ctx.currentTime, 0.06);
        if (muted && seqTimer) {
          clearTimeout(seqTimer);
          seqTimer = null;
        } else if (!muted) {
          ensure();
        }
      }
      return muted;
    },
    setThrust(active) {
      if (!ctx || !thrustGain) return;
      const target = !muted && active ? 0.045 : 0;
      thrustGain.gain.setTargetAtTime(target, ctx.currentTime, 0.04);
    },
    playScan() {
      tone(340, 880, 0.28, 'sine', 0.075);
      tone(680, 1240, 0.22, 'triangle', 0.035, 0.06);
    },
    playDiscovery() {
      tone(440, 440, 0.22, 'triangle', 0.08, 0);
      tone(554.37, 554.37, 0.24, 'triangle', 0.08, 0.07);
      tone(659.25, 659.25, 0.34, 'sine', 0.09, 0.14);
      tone(880, 880, 0.42, 'sine', 0.07, 0.21);
    },
    playWarp() {
      tone(140, 740, 0.55, 'sawtooth', 0.055);
      tone(280, 96, 0.48, 'sine', 0.08, 0.16);
    },
    playHit() {
      tone(160, 48, 0.24, 'sawtooth', 0.09);
    },
  };
}
