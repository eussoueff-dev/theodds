// Sound helper shared by every mode.
//
// The sounds are generated in code when the app starts (no audio files),
// turned into small WAV clips, and played through Howler.js.
// To use real sound files later, replace the `src` in createSound().
//
// Usage:
//   const sound = createSound();
//   sound.play('tick');   // Crate tiles and Wheel pegs
//   sound.play('win');    // winner screen
//   sound.play('card');   // a card swish (Cards mode: shuffle and deal)
//   sound.play('flip');   // a card snapping face up (Cards mode)
//   sound.play('clack');  // roulette ball hitting a deflector or fret
//   sound.play('drop');   // roulette ball settling in its pocket
//   sound.play('tunnel'); // Walkout: crowd murmur swelling into a whoosh (2.6 s)
//   sound.play('boom');   // Walkout: a flare going off
//   sound.play('hit');    // Walkout: a clue landing
//   sound.play('roar');   // Walkout: the crowd roaring at the name
//   sound.stop('tunnel'); // cut a long sound short (for example when a mode is destroyed)
//   sound.startLoop('roll'); sound.setLoopRate('roll', 1.4); sound.stopLoop('roll');
//   sound.setEnabled(false);

import { Howl, Howler } from 'howler';

const SAMPLE_RATE = 44100;

// Repeats of the same sound closer together than this are skipped, so fast
// sequences (a racing strip, 500 cards being dealt) don't blur into a buzz.
const MIN_GAP_MS = {
  tick: 25,
  card: 30,
  clack: 40,
  hit: 60,
};

// Loop playback speed is kept in this range (1 = normal speed).
const MIN_LOOP_RATE = 0.5;
const MAX_LOOP_RATE = 2;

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

// A soft card "swish": a burst of noise that starts bright and turns duller
// as it fades, like a card sliding over another card.
function makeCard() {
  const duration = 0.12;
  const length = Math.round(SAMPLE_RATE * duration);
  const samples = new Float32Array(length);
  let smooth = 0; // the noise after a simple low-pass filter
  let previous = 0;

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    // Math.random is fine here: it only shapes the sound, never the result.
    const noise = Math.random() * 2 - 1;

    // The filter gets "heavier" over time, so the sound loses its brightness.
    const heaviness = 0.25 + 0.6 * (t / duration);
    smooth += (1 - heaviness) * (noise - smooth);
    const edge = smooth - previous; // the quick changes only: removes any rumble
    previous = smooth;

    const envelope = Math.min(1, t / 0.008) * Math.exp(-t / 0.035);
    samples[i] = (edge * 0.6 + smooth * 0.4) * envelope;
  }

  return normalize(samples, 0.6);
}

// A card snapping face up on the table: a tiny click, a short knock and a
// low thump underneath.
function makeFlip() {
  const length = Math.round(SAMPLE_RATE * 0.09);
  const samples = new Float32Array(length);

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    const click = (Math.random() * 2 - 1) * Math.exp(-t / 0.0012);
    const knock = Math.sin(2 * Math.PI * 900 * t) * Math.exp(-t / 0.012);
    const thump = Math.sin(2 * Math.PI * 110 * t) * Math.exp(-t / 0.035);
    samples[i] = click * 0.5 + knock * 0.35 + thump * 0.6;
  }

  return normalize(samples, 0.8);
}

// The roulette ball rolling on the track: a soft rumble that pulses ten
// times a second (the ball going round), with a faint low hum.
// It is made to loop with no click: the end is blended into the start,
// and the pulse and hum fit a whole number of times into the loop.
function makeRoll() {
  const loopLength = Math.round(SAMPLE_RATE * 1.2);
  const blend = Math.round(SAMPLE_RATE * 0.1);
  const raw = new Float32Array(loopLength + blend);
  let smooth = 0;

  for (let i = 0; i < raw.length; i++) {
    const t = i / SAMPLE_RATE;
    // Math.random is fine here: it only shapes the sound, never the result.
    smooth += 0.08 * (Math.random() * 2 - 1 - smooth); // low-passed noise: a rumble
    const pulse = 0.6 + 0.4 * Math.sin(2 * Math.PI * 10 * t); // 12 pulses per loop
    const hum = Math.sin(2 * Math.PI * 120 * t) * 0.15; // 144 cycles per loop
    raw[i] = smooth * 3 * pulse + hum * pulse;
  }

  // Blend the extra tail into the start, so the loop point is seamless.
  const samples = raw.slice(0, loopLength);
  for (let i = 0; i < blend; i++) {
    const mix = i / blend;
    samples[i] = raw[i] * mix + raw[loopLength + i] * (1 - mix);
  }
  return normalize(samples, 0.5);
}

// The ball hitting a deflector or a fret: a bright click and a hollow knock.
function makeClack() {
  const length = Math.round(SAMPLE_RATE * 0.03);
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    const click = (Math.random() * 2 - 1) * Math.exp(-t / 0.0008);
    const bright = Math.sin(2 * Math.PI * 2400 * t) * Math.exp(-t / 0.004);
    const knock = Math.sin(2 * Math.PI * 620 * t) * Math.exp(-t / 0.009);
    samples[i] = click * 0.4 + bright * 0.35 + knock * 0.5;
  }
  return normalize(samples, 0.75);
}

// The ball settling in its pocket: a soft low thud and a tiny rattle.
function makeDrop() {
  const length = Math.round(SAMPLE_RATE * 0.12);
  const samples = new Float32Array(length);
  const rattles = [0.03, 0.055, 0.075]; // seconds: small bounces in the pocket

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    let value = Math.sin(2 * Math.PI * 90 * t) * Math.exp(-t / 0.04);
    rattles.forEach((at, n) => {
      if (t < at) return;
      const local = t - at;
      value += Math.sin(2 * Math.PI * 1500 * local) * Math.exp(-local / 0.003) * (0.35 - n * 0.1);
    });
    samples[i] = value;
  }
  return normalize(samples, 0.8);
}

// ---------- Walkout sounds ----------

// A simple one-pole low-pass filter: keeps the sound below `frequency` Hz.
// Call the returned function once per sample.
function lowPass(frequency) {
  let value = 0;
  return (input, cutoff = frequency) => {
    const amount = 1 - Math.exp((-2 * Math.PI * cutoff) / SAMPLE_RATE);
    value += amount * (input - value);
    return value;
  };
}

// The sound of a crowd far away: noise kept between about 250 Hz and
// `top` Hz (voices), with a slow uneven wobble so it sounds like many people.
function crowdNoise(top) {
  const high = lowPass(top);
  const low = lowPass(250);
  return (t) => {
    // Math.random is fine here: it only shapes the sound, never the result.
    const noise = Math.random() * 2 - 1;
    const band = high(noise) - low(noise);
    const wobble = 0.7 + 0.12 * Math.sin(2 * Math.PI * 3.1 * t) + 0.1 * Math.sin(2 * Math.PI * 4.7 * t + 1) + 0.08 * Math.sin(2 * Math.PI * 7.3 * t + 2);
    return band * wobble;
  };
}

// Fade the first and last few milliseconds, so a sound never starts or
// stops with a click.
function softEdges(samples, ms = 8) {
  const edge = Math.round((SAMPLE_RATE * ms) / 1000);
  for (let i = 0; i < edge && i < samples.length; i++) {
    const mix = i / edge;
    samples[i] *= mix;
    samples[samples.length - 1 - i] *= mix;
  }
  return samples;
}

// The tunnel: a distant crowd that swells as we walk, then a whoosh that
// rises in pitch and peaks at 2.4 s (when the flare goes off).
function makeTunnel() {
  const duration = 2.6;
  const peakAt = 2.4;
  const whooshFrom = 1.5;
  const length = Math.round(SAMPLE_RATE * duration);
  const samples = new Float32Array(length);
  const crowd = crowdNoise(1400);
  const whooshFilter = lowPass(400);

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    const walked = Math.min(1, t / peakAt); // 0 to 1 along the tunnel
    const afterPeak = t <= peakAt ? 1 : Math.exp(-(t - peakAt) / 0.08); // the crowd falls away too
    let value = crowd(t) * (0.35 + 0.65 * walked * walked) * afterPeak * 5;

    if (t >= whooshFrom) {
      // The whoosh gets brighter and louder until the peak, then dies away fast.
      const rise = Math.min(1, (t - whooshFrom) / (peakAt - whooshFrom));
      const cutoff = 400 + 5600 * rise * rise;
      const loudness = t <= peakAt ? rise * rise : Math.exp(-(t - peakAt) / 0.05);
      value += whooshFilter(Math.random() * 2 - 1, cutoff) * loudness * 0.8;
    }
    samples[i] = value;
  }

  return softEdges(normalize(samples, 0.75), 20);
}

// A flare going off: a deep boom that drops in pitch, with a short burst
// of noise on top for the "crack".
function makeBoom() {
  const duration = 0.9;
  const length = Math.round(SAMPLE_RATE * duration);
  const samples = new Float32Array(length);
  const crack = lowPass(2200);
  let phase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    const frequency = 40 + 90 * Math.exp(-t / 0.12); // 130 Hz falling to 40 Hz
    phase += (2 * Math.PI * frequency) / SAMPLE_RATE;
    const attack = Math.min(1, t / 0.004);
    const body = (Math.sin(phase) + 0.4 * Math.sin(phase * 0.5)) * attack * Math.exp(-t / 0.3);
    const burst = crack(Math.random() * 2 - 1) * Math.exp(-t / 0.06) * 2.5;
    samples[i] = body + burst;
  }

  return softEdges(normalize(samples, 0.9));
}

// A clue landing on the screen: a short low thud with a click on top.
function makeHit() {
  const duration = 0.15;
  const length = Math.round(SAMPLE_RATE * duration);
  const samples = new Float32Array(length);
  let phase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    phase += (2 * Math.PI * (55 + 45 * Math.exp(-t / 0.03))) / SAMPLE_RATE; // 100 Hz falling to 55 Hz
    const thud = Math.sin(phase) * Math.exp(-t / 0.05);
    const knock = Math.sin(2 * Math.PI * 320 * t) * Math.exp(-t / 0.015);
    const click = (Math.random() * 2 - 1) * Math.exp(-t / 0.0015);
    samples[i] = thud * 0.8 + knock * 0.35 + click * 0.4;
  }

  return softEdges(normalize(samples, 0.8), 2);
}

// The crowd roaring at the name: a bright, loud crowd that swells in
// quickly and fades out slowly.
function makeRoar() {
  const duration = 1.8;
  const length = Math.round(SAMPLE_RATE * duration);
  const samples = new Float32Array(length);
  const crowd = crowdNoise(3200);

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    const swell = Math.min(1, t / 0.15);
    const fade = t < 0.4 ? 1 : Math.exp(-(t - 0.4) / 0.5);
    samples[i] = crowd(t) * swell * fade;
  }

  return softEdges(normalize(samples, 0.7), 20);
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

// The one sound helper the whole app shares, so the Sound on/off toggle
// applies everywhere. It is created the first time it is asked for.
// main.js passes it to modes in play(options); a mode that needs sound
// outside a draw (like the Cards Shuffle button) can call getSound().
let shared = null;
export function getSound() {
  if (!shared) shared = createSound();
  return shared;
}

export function createSound() {
  const sounds = {
    // pool: how many copies of a sound can overlap at once.
    tick: new Howl({ src: [encodeWav(makeTick())], format: ['wav'], volume: 0.5, pool: 12 }),
    win: new Howl({ src: [encodeWav(makeWin())], format: ['wav'], volume: 0.9 }),
    card: new Howl({ src: [encodeWav(makeCard())], format: ['wav'], volume: 0.45, pool: 10 }),
    flip: new Howl({ src: [encodeWav(makeFlip())], format: ['wav'], volume: 0.8 }),
    roll: new Howl({ src: [encodeWav(makeRoll())], format: ['wav'], volume: 0.5, loop: true }),
    clack: new Howl({ src: [encodeWav(makeClack())], format: ['wav'], volume: 0.6, pool: 6 }),
    drop: new Howl({ src: [encodeWav(makeDrop())], format: ['wav'], volume: 0.8 }),
    tunnel: new Howl({ src: [encodeWav(makeTunnel())], format: ['wav'], volume: 0.6 }),
    boom: new Howl({ src: [encodeWav(makeBoom())], format: ['wav'], volume: 0.9, pool: 3 }),
    hit: new Howl({ src: [encodeWav(makeHit())], format: ['wav'], volume: 0.7, pool: 4 }),
    roar: new Howl({ src: [encodeWav(makeRoar())], format: ['wav'], volume: 0.7 }),
  };

  let enabled = true; // sound is on by default
  const lastPlayedAt = {}; // per sound, for the MIN_GAP_MS limit
  const loops = {}; // name -> Howler id of the looping copy that is playing

  return {
    // Play a sound by name (see the list at the top of this file).
    // Does nothing while sound is off.
    play(name) {
      if (!enabled || !sounds[name]) return;

      const gap = MIN_GAP_MS[name];
      if (gap) {
        const now = performance.now();
        if (now - (lastPlayedAt[name] ?? -Infinity) < gap) return;
        lastPlayedAt[name] = now;
      }

      sounds[name].play();
    },

    // Start a looping sound (for example 'roll'). Does nothing while sound is
    // off, or if that loop is already playing.
    startLoop(name) {
      if (!enabled || !sounds[name] || loops[name] !== undefined) return;
      loops[name] = sounds[name].play();
    },

    // Change how fast a playing loop runs (1 = normal). Does nothing if it isn't playing.
    setLoopRate(name, rate) {
      const id = loops[name];
      if (id === undefined) return;
      sounds[name].rate(Math.min(MAX_LOOP_RATE, Math.max(MIN_LOOP_RATE, rate)), id);
    },

    // Change the volume of a playing loop (0 to 1). Does nothing if it isn't playing.
    setLoopVolume(name, volume) {
      const id = loops[name];
      if (id === undefined) return;
      sounds[name].volume(Math.min(1, Math.max(0, volume)), id);
    },

    // Stop every playing copy of a sound, for example a long sound like
    // 'tunnel' or 'roar' when a mode is destroyed mid-reveal.
    stop(name) {
      if (!sounds[name]) return;
      sounds[name].stop();
      delete loops[name];
    },

    // Stop a looping sound.
    stopLoop(name) {
      const id = loops[name];
      if (id === undefined) return;
      sounds[name].stop(id);
      delete loops[name];
    },

    // Turn all sound on or off. Turning it off also stops anything playing,
    // including loops.
    setEnabled(on) {
      enabled = Boolean(on);
      if (!enabled) {
        Howler.stop();
        for (const name of Object.keys(loops)) delete loops[name];
      }
    },

    isEnabled() {
      return enabled;
    },
  };
}
