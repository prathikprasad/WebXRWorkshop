// ponytail: every sound is synthesised with WebAudio, so there are no audio files
// to license or load. Swap in AudioSource + real samples when the sound design matters.
let ctx: AudioContext | null = null;
let master: GainNode;

function ac() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Call from any user gesture (click, XR select/squeeze) so audio is allowed. */
export const unlockAudio = () => void ac();

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'square', vol = 0.12) {
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.05);
}

let noiseBuf: AudioBuffer | null = null;
/** One second of white noise, shared by every noise-based sound. */
function noiseBuffer(c: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function noise(at: number, dur: number, vol: number, from: number, to: number) {
  const c = ac();
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(master);
  src.start(at);
  src.stop(at + dur);
}

function melody(notes: [number, number][], bpm: number, type: OscillatorType, vol = 0.1) {
  const beat = 60 / bpm;
  let t = ac().currentTime + 0.05;
  for (const [n, beats] of notes) {
    if (n > 0) tone(midi(n), t, beats * beat * 0.9, type, vol);
    t += beats * beat;
  }
}

const now = () => ac().currentTime;

export const sfx = {
  crackle: () => noise(now(), 0.03 + Math.random() * 0.05, 0.25, 2500, 1200),
  whoosh: () => noise(now(), 0.7, 0.5, 300, 2400),
  pop: (delay = 0) => {
    noise(now() + delay, 0.5, 0.6, 1800, 200);
    tone(90, now() + delay, 0.3, 'sine', 0.3);
  },
  ink: () => {
    tone(220, now(), 0.4, 'sine', 0.25);
    tone(110, now() + 0.15, 0.8, 'sine', 0.25);
  },
  error: (delay = 0) => {
    tone(midi(57), now() + delay, 0.18, 'square', 0.1);
    tone(midi(52), now() + delay + 0.12, 0.3, 'square', 0.1);
  },
  // Jingle Bells (J. L. Pierpont, 1857 — public domain)
  jingle: () =>
    melody(
      [
        [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2],
        [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4],
        [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5],
        [64, 1], [62, 1], [62, 1], [64, 1], [62, 2], [67, 2],
      ],
      180,
      'triangle',
      0.18,
    ),
  party: () => {
    const bass = [45, 45, 57, 45, 48, 48, 60, 48, 43, 43, 55, 43, 40, 40, 52, 52];
    melody(bass.flatMap((n) => [[n, 0.5] as [number, number]]).concat(bass.map((n) => [n, 0.5])), 128, 'sawtooth', 0.08);
    const lead = [69, 72, 76, 72, 74, 72, 69, 0, 67, 71, 74, 71, 72, 71, 67, 0];
    melody(lead.concat(lead).map((n) => [n, 0.5]), 128, 'square', 0.05);
  },
  chime: () => melody([[72, 0.5], [76, 0.5], [79, 0.5], [84, 2]], 140, 'sine', 0.2),
  // Hourglass: everything winds down, sand trickles, then it winds back up.
  slowmo: () => {
    sweep(520, 55, now(), 0.9, 'sawtooth', 0.12);
    swell(now() + 0.5, 3.8, 0.12, 'highpass', 4000);
    sweep(55, 520, now() + 4.4, 0.6, 'sawtooth', 0.09);
  },
  // Brahms' Lullaby (J. Brahms, 1868 — public domain), as a soft music box.
  lullaby: () => {
    const tune: [number, number][] = [
      [76, 0.5], [76, 0.5], [79, 2], [76, 0.5], [76, 0.5], [79, 2],
      [76, 0.5], [79, 0.5], [84, 1], [83, 1.5], [81, 0.5], [81, 1], [79, 1],
      [74, 0.5], [76, 0.5], [77, 1], [74, 1], [74, 0.5], [76, 0.5], [77, 2],
      [74, 0.5], [77, 0.5], [83, 0.5], [81, 0.5], [79, 1], [83, 1], [84, 3],
    ];
    melody(tune, 96, 'sine', 0.16);
    melody(tune.map(([n, b]) => [n + 12, b]), 96, 'triangle', 0.03); // octave sparkle = music box
  },
  hiss: () => noise(now(), 1.8, 0.35, 5000, 2600),
  flutter: () => {
    for (let i = 0; i < 16; i++) noise(now() + i * 0.07, 0.05, 0.25, 1400 + Math.random() * 800, 2600);
  },
  ding: () => {
    tone(midi(88), now(), 0.25, 'sine', 0.12);
    tone(midi(84), now() + 0.12, 0.4, 'sine', 0.12);
  },
  bubblePop: () => sweep(700, 1600, now(), 0.07, 'sine', 0.25),
  trombone: () => melody([[67, 1], [66, 1], [65, 1], [64, 3]], 92, 'sawtooth', 0.08),
  foam: () => noise(now(), 1.3, 0.55, 900, 250),
  zap: () => {
    noise(now(), 0.14, 0.45, 3000, 7000);
    tone(55, now(), 0.14, 'square', 0.12);
  },
  // Angry, wordless ranting: buzzy syllables through a vowel-ish bandpass, pitch falling on each.
  yell: () => {
    const c = ac();
    let at = now();
    for (let i = 0; i < 8; i++) {
      const d = 0.1 + Math.random() * 0.16;
      const f0 = 160 + Math.random() * 110;
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 1.2, at);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.8, at + d);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3;
      bp.frequency.value = 600 + Math.random() * 700;
      const g = c.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.4, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, at + d);
      o.connect(bp).connect(g).connect(master);
      o.start(at);
      o.stop(at + d + 0.05);
      at += d + 0.03 + Math.random() * 0.07;
    }
  },
  psst: () => {
    noise(now(), 1.3, 0.5, 6500, 3000);
    for (let i = 0; i < 10; i++) noise(now() + 0.2 + i * 0.09, 0.03, 0.15, 5000, 4000);
  },
  wrapPop: () => noise(now(), 0.035, 0.6, 3200, 1400),
  kernelPop: () => {
    noise(now(), 0.05, 0.45, 1300, 600);
    tone(260 + Math.random() * 120, now(), 0.05, 'triangle', 0.12);
  },
  sizzle: () => noise(now(), 2.6, 0.35, 7500, 4000),
  waves: () => {
    for (let i = 0; i < 3; i++) swell(now() + i * 2, 2.4, 0.35, 'lowpass', 700);
  },
  ching: () => {
    tone(midi(96), now(), 0.18, 'sine', 0.1);
    tone(midi(100), now() + 0.05, 0.3, 'sine', 0.08);
  },
  hum: () => sweep(55, 95, now(), 1.4, 'sawtooth', 0.08),
  rain: () => swell(now(), 4.6, 0.3, 'bandpass', 3500),
  // Energy beam: a rising ignition, a steady buzzing hum, then a falling retract.
  saber: () => {
    sweep(140, 75, now(), 0.35, 'sawtooth', 0.14);
    drone(78, now() + 0.2, 2.2, 'sawtooth', 0.07);
    drone(156, now() + 0.2, 2.2, 'square', 0.02);
    sweep(75, 160, now() + 2.4, 0.35, 'sawtooth', 0.1);
  },
  crystal: () => {
    tone(1318, now(), 3, 'sine', 0.1);
    tone(1325, now(), 3, 'sine', 0.1); // slightly detuned pair = shimmering beat
    tone(1976, now() + 0.1, 2, 'sine', 0.04);
  },
  thud: () => {
    noise(now(), 0.5, 0.6, 320, 80);
    tone(58, now(), 0.4, 'sine', 0.35);
  },
  whistle: () => sweep(350, 2400, now(), 1, 'sine', 0.09),
  boom: () => {
    noise(now(), 1.8, 0.9, 420, 50);
    sweep(95, 28, now(), 1.4, 'sine', 0.55);
  },
  galaxy: () => melody([[60, 1], [67, 1], [72, 1], [76, 1], [79, 3]], 80, 'sine', 0.1),
  grow: () => melody([[60, 0.25], [64, 0.25], [67, 0.25], [72, 0.25], [76, 1.5]], 200, 'sine', 0.15),
};

/** Steady tone that holds at `vol`, with short fades in and out (tone() decays instead). */
function drone(freq: number, at: number, dur: number, type: OscillatorType, vol: number) {
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.05);
  g.gain.setValueAtTime(vol, at + dur - 0.15);
  g.gain.linearRampToValueAtTime(0, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.05);
}

/** Filtered noise that swells up and fades away (waves, rain). */
function swell(at: number, dur: number, vol: number, type: BiquadFilterType, freq: number) {
  const c = ac();
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + dur * 0.4);
  g.gain.linearRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(master);
  src.start(at);
  src.stop(at + dur);
}

function sweep(from: number, to: number, at: number, dur: number, type: OscillatorType, vol: number) {
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.05);
}
