// Sintetiza una pista instrumental original (15 s) y la codifica a AAC.
// Uso: node tools/make-music.js  ->  assets/music.m4a
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const SR = 44100, DUR = 15, N = SR * DUR;
const L = new Float32Array(N), R = new Float32Array(N);
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
// Cmaj7 - Am7 - Fmaj7 - G6 (3.75 s cada acorde)
const chords = [
  [48, 52, 55, 59], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 55, 59],
];
const chordLen = DUR / chords.length;
function add(start, dur, f, amp, pan, kind) {
  const s0 = Math.floor(start * SR), n = Math.floor(dur * SR);
  for (let i = 0; i < n && s0 + i < N; i++) {
    const t = i / SR;
    let env, v;
    if (kind === 'pluck') {
      env = Math.min(1, t / 0.006) * Math.exp(-t * 2.4);
      v = Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 3) + 0.12 * Math.sin(6 * Math.PI * f * t) * Math.exp(-t * 5);
    } else {
      const a = Math.min(1, t / 0.9), r = Math.min(1, (dur - t) / 0.9);
      env = a * r;
      v = Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * f * 1.003 * t);
    }
    const x = v * env * amp;
    L[s0 + i] += x * (1 - pan) * 0.5 * 2 * 0.5 + x * (1 - pan) * 0.5;
    R[s0 + i] += x * (1 + pan) * 0.5 * 2 * 0.5 + x * (1 + pan) * 0.5;
  }
}
chords.forEach((ch, ci) => {
  const t0 = ci * chordLen;
  ch.forEach((m) => add(t0, chordLen + 0.9, hz(m), 0.05, 0, 'pad'));
  add(t0, 2.2, hz(ch[0] - 12), 0.16, 0, 'pluck');
  const pat = [1, 2, 3, 2, 3, 2, 1, 2];
  const step = chordLen / 8;
  pat.forEach((p, k) => {
    const m = ch[p] + 12 + (k === 4 ? 12 : 0);
    add(t0 + k * step, 1.8, hz(m), 0.13, (k % 2 ? 0.3 : -0.3), 'pluck');
  });
});
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const g = 0.8 / peak;
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.round(L[i] * g * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(R[i] * g * 32767), 46 + i * 4);
}
const wav = path.join(require('os').tmpdir(), 'tour15-music.wav');
fs.writeFileSync(wav, buf);
const out = path.join(__dirname, '..', 'assets', 'music.m4a');
const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', wav,
  '-af', 'aecho=0.8:0.55:280|520:0.28|0.18,afade=t=in:d=0.6,afade=t=out:st=13:d=2,atrim=0:15,asetpts=N/SR/TB',
  '-c:a', 'aac', '-b:a', '160k', out], { stdio: 'inherit' });
fs.unlinkSync(wav);
process.exit(r.status || 0);
