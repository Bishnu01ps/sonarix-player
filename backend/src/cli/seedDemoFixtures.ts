import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../../../shared/fixtures/signals");

/**
 * Generates original synthetic WAV test signals (44.1 kHz, 16-bit PCM stereo).
 * Zero copyrighted audio — strictly mathematical waveforms for testing playback, EQ, BPM, and sync.
 */
function buildWav(sampleRate: number, durationSec: number, generator: (t: number, ch: number) => number): Buffer {
  const numChannels = 2;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * numChannels * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * numChannels * 2, 28);
  buf.writeUInt16LE(numChannels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    for (let ch = 0; ch < numChannels; ch++) {
      const s = Math.max(-1, Math.min(1, generator(t, ch)));
      buf.writeInt16LE(Math.round(s * 32767), offset);
      offset += 2;
    }
  }
  return buf;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const signals = [
  {
    name: "edm-pulse-128bpm.wav",
    categoryId: "cat-edm-songs",
    title: "Synthetic Pulse 128",
    bpm: 128,
    key: "Am",
    buf: buildWav(44100, 4.0, (t) => {
      const beatPeriod = 60 / 128;
      const beatPhase = (t % beatPeriod) / beatPeriod;
      const kick = Math.exp(-beatPhase * 12) * Math.sin(2 * Math.PI * (120 * Math.exp(-beatPhase * 8) + 45) * t);
      const pad = 0.22 * Math.sin(2 * Math.PI * 220 * t) + 0.12 * Math.sin(2 * Math.PI * 330 * t);
      return Math.tanh(kick * 0.9 + pad);
    })
  },
  {
    name: "sound-check-1khz.wav",
    categoryId: "cat-sound-check",
    title: "Reference Tone 1 kHz",
    bpm: 120,
    key: "C",
    buf: buildWav(44100, 2.0, (t, ch) => {
      const freq = ch === 0 ? 1000 : 1000;
      const env = Math.min(1, t * 20) * Math.min(1, (2.0 - t) * 20);
      return 0.5 * env * Math.sin(2 * Math.PI * freq * t);
    })
  },
  {
    name: "drop-sweep-128bpm.wav",
    categoryId: "cat-drop",
    title: "Synthetic Drop Sweep",
    bpm: 128,
    key: "Em",
    buf: buildWav(44100, 4.0, (t) => {
      const sweepFreq = 80 + t * t * 180;
      const bass = 0.4 * Math.sin(2 * Math.PI * 55 * t);
      const riser = 0.3 * Math.sin(2 * Math.PI * sweepFreq * t) * Math.min(1, t / 3.5);
      return Math.tanh(bass + riser);
    })
  }
];

const meta = signals.map((s) => {
  const full = path.join(OUT_DIR, s.name);
  fs.writeFileSync(full, s.buf);
  const sha256 = crypto.createHash("sha256").update(s.buf).digest("hex");
  console.log(`Generated ${s.name} (${s.buf.length} bytes, sha256=${sha256.slice(0, 12)}...)`);
  return { file: s.name, title: s.title, categoryId: s.categoryId, bpm: s.bpm, key: s.key, size: s.buf.length, sha256 };
});

fs.writeFileSync(path.join(OUT_DIR, "index.json"), JSON.stringify(meta, null, 2) + "\n");
