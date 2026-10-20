// Synthesizes the game's sound effects as 16-bit mono WAV files into
// assets/sounds/. Generated instead of downloaded: no licensing questions,
// tiny files, and easy to tweak. Run: node scripts/generate-sounds.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 22050;
const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "sounds");

/** notes: [freqHz, startSec, durSec, wave, volume] */
function render(lengthSec, notes) {
  const samples = new Float32Array(Math.ceil(lengthSec * RATE));
  for (const [freq, start, dur, wave = "sine", vol = 0.5, slideTo] of notes) {
    const s0 = Math.floor(start * RATE);
    const n = Math.floor(dur * RATE);
    let phase = 0;
    for (let i = 0; i < n && s0 + i < samples.length; i++) {
      const t = i / n;
      const f = slideTo ? freq + (slideTo - freq) * t : freq;
      phase += (2 * Math.PI * f) / RATE;
      let v;
      if (wave === "square") v = Math.sign(Math.sin(phase)) * 0.6;
      else if (wave === "saw") v = ((phase / Math.PI) % 2) - 1;
      else v = Math.sin(phase) + 0.25 * Math.sin(2 * phase); // warm sine
      // Short attack, exponential-ish decay: plucky and soft.
      const env = Math.min(1, i / (0.005 * RATE)) * Math.pow(1 - t, 1.6);
      samples[s0 + i] += v * env * vol;
    }
  }
  return samples;
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const sounds = {
  // Game-show buzzer: two detuned low squares.
  buzz: render(0.6, [
    [140, 0, 0.6, "square", 0.35],
    [147, 0, 0.6, "square", 0.35],
    [280, 0, 0.25, "saw", 0.15],
  ]),
  // Bright major arpeggio + sparkle.
  correct: render(1.0, [
    [523.25, 0.0, 0.35, "sine", 0.45],
    [659.25, 0.1, 0.35, "sine", 0.45],
    [783.99, 0.2, 0.4, "sine", 0.45],
    [1046.5, 0.3, 0.7, "sine", 0.5],
    [2093, 0.32, 0.4, "sine", 0.12],
  ]),
  // Sad trombone-ish "wah wah".
  wrong: render(0.9, [
    [311, 0.0, 0.3, "saw", 0.22, 294],
    [277, 0.3, 0.6, "saw", 0.22, 233],
  ]),
  // Soft pop for joins / small UI feedback.
  pop: render(0.15, [[880, 0, 0.12, "sine", 0.4, 1320]]),
  // Fanfare for the final results.
  fanfare: render(1.6, [
    [392, 0.0, 0.18, "square", 0.18],
    [392, 0.2, 0.18, "square", 0.18],
    [392, 0.4, 0.18, "square", 0.18],
    [523.25, 0.6, 0.9, "square", 0.2],
    [659.25, 0.6, 0.9, "sine", 0.3],
    [783.99, 0.6, 1.0, "sine", 0.3],
  ]),
};

mkdirSync(outDir, { recursive: true });
for (const [name, samples] of Object.entries(sounds)) {
  writeFileSync(join(outDir, `${name}.wav`), wav(samples));
  console.log(`assets/sounds/${name}.wav`);
}
