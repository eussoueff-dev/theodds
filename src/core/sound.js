// Sound helper shared by every mode.
//
// The sounds are generated in code when the app starts (no audio files),
// turned into small WAV clips, and played through Howler.js.
// To use real sound files later, replace the `src` in createSound().
//
// Usage:
//   const sound = createSound();
//   sound.play('tick');
//   sound.play('win');
//   sound.setEnabled(false);

import { Howl, Howler } from 'howler';

const SAMPLE_RATE = 44100;

// Ticks closer together than this are skipped, so they don't blur into a buzz
// when the strip is moving very fast.
const MIN_TICK_GAP_MS = 25;

// ---------- Building the sounds ----------

// A short plastic "click", like a case-opening tick: a quick burst of noise
// on top of a high tone, both fading out in a few milliseconds.
function makeTick() {
  const length = Math.round(SAMPLE_RATE * 0.04);
  const samples = new Float32Array(length);

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    const tone = Math.sin(2 * Math.PI * 1750 * t) * Math.exp(-t / 0.006);
    // Math.random is fine here: it only shapes the sound, never the result.
    const noise = (Math.random() * 2 - 1) * Math.exp(-t / 0.0015);
    samples[i] = tone * 0.55 + noise * 0.45;
  }

  return normalize(samples, 0.7);
}

// The win sound: a low stadium "boom" followed by a bright rising chord
// (C, E, G, high C) that rings out.
function makeWin() {
  const duration = 1.8;
  const length = Math.round(SAMPLE_RATE * duration);
  const samples = new Float32Array(length);

  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  const noteGap = 0.07; // seconds between each note starting

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;

    // Low boom with a falling pitch.
    let value = Math.sin(2 * Math.PI * (70 - 30 * t) * t) * Math.exp(-t / 0.18) * 0.9;

    // The chord, one note after another.
    notes.forEach((frequency, n) => {
      const start = n * noteGap;
      if (t < start) return;
      const local = t - start;
      const envelope = Math.min(1, local / 0.01) * Math.exp(-local / 0.55);
      const note =
        Math.sin(2 * Math.PI * frequency * local) +
        Math.sin(2 * Math.PI * frequency * 2 * local) * 0.3 + // brightness
        Math.sin(2 * Math.PI * frequency * 1.003 * local) * 0.5; // slight shimmer
      value += note * envelope * 0.28;
    });

    samples[i] = value;
  }

  return normalize(samples, 0.85);
}

// Scale the samples so the loudest point reaches `peak` (between 0 and 1).
function normalize(samples, peak) {
  let loudest = 0;
  for (const s of samples) loudest = Math.max(loudest, Math.abs(s));
  if (loudest > 0) {
    for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] / loudest) * peak;
  }
  return samples;
}

// Turn samples (numbers from -1 to 1) into a 16-bit mono WAV file,
// returned as a data URI that Howler can play.
export function encodeWav(samples, sampleRate = SAMPLE_RATE) {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeText = (offset, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  // Standard 44-byte WAV header.
  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true); // size of this header part
  view.setUint16(20, 1, true); // format: plain PCM
  view.setUint16(22, 1, true); // channels: mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bytes per second
  view.setUint16(32, 2, true); // bytes per sample
  view.setUint16(34, 16, true); // bits per sample
  writeText(36, 'data');
  view.setUint32(40, dataBytes, true);

  // The samples themselves.
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, clamped * 0x7fff, true);
  }

  // Convert to base64 for the data URI.
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

// ---------- The sound helper ----------

export function createSound() {
  const sounds = {
    // pool: how many ticks can overlap at once.
    tick: new Howl({ src: [encodeWav(makeTick())], format: ['wav'], volume: 0.5, pool: 12 }),
    win: new Howl({ src: [encodeWav(makeWin())], format: ['wav'], volume: 0.9 }),
  };

  let enabled = true; // sound is on by default
  let lastTickAt = 0;

  return {
    // Play a sound by name ('tick' or 'win'). Does nothing while sound is off.
    play(name) {
      if (!enabled || !sounds[name]) return;

      if (name === 'tick') {
        const now = performance.now();
        if (now - lastTickAt < MIN_TICK_GAP_MS) return;
        lastTickAt = now;
      }

      sounds[name].play();
    },

    // Turn all sound on or off. Turning it off also stops anything playing.
    setEnabled(on) {
      enabled = Boolean(on);
      if (!enabled) Howler.stop();
    },

    isEnabled() {
      return enabled;
    },
  };
}
