// Soundtracks are written in code and rendered on the device to the exact length of the film.
const TRACKS = {
  night: { name: 'Night flight', about: 'Driving synths', bpm: 116, chords: [[45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 60, 64], [43, 55, 59, 62]], kick: [0, 4, 8, 12], snare: [4, 12], hat: 'eighth', bass: 'pulse', lead: 'arp', cut: 1500 },
  sun: { name: 'Golden hour', about: 'Warm and bouncy', bpm: 104, chords: [[41, 57, 60, 64], [43, 59, 62, 65], [40, 55, 59, 64], [45, 55, 60, 64]], kick: [0, 7, 10], snare: [4, 12], hat: 'swing', bass: 'groove', lead: 'pluck', cut: 1100 },
  drift: { name: 'Slow drift', about: 'Wide and calm', bpm: 92, chords: [[38, 57, 62, 66], [47, 54, 59, 62], [43, 55, 59, 62], [45, 57, 61, 64]], kick: [0, 10], snare: [8], hat: 'none', bass: 'long', lead: 'bell', cut: 900 },
};
const hz = m => 440 * 2 ** ((m - 69) / 12);

const SR = 44100, TAU = Math.PI * 2;

// Each sound is made once as a short sample, then mixed in wherever it plays.
const HISS = (() => { const n = new Float32Array(SR); let s = 1; for (let i = 0; i < SR; i++) n[i] = (s = s * 16807 % 2147483647) / 1073741824 - 1; return n; })();
const made = new Map();
function sample(key, len, f) { if (!made.has(key)) { const n = Math.round(len * SR), a = new Float32Array(n), g = f(); for (let i = 0; i < n; i++) a[i] = g(i / SR, i) * Math.min(1, i / 60, (n - i) / 400); made.set(key, a); } return made.get(key); }
const kick = () => sample('kick', .5, () => { let p = 0; return t => { p += (46 + 110 * Math.exp(-t * 32)) / SR; return Math.sin(TAU * p) * Math.exp(-t * 8.5); }; });
const snare = () => sample('snare', .35, () => { let a = 0, b = 0; return (t, i) => { a += (HISS[i] - a) * .45; b += (a - b) * .12; return (a - b) * 1.5 * Math.exp(-t * 17) + .4 * Math.sin(TAU * 190 * t) * Math.exp(-t * 32); }; });
const hat = open => sample('hat' + open, open ? .22 : .08, () => { let a = 0, b = 0; return (t, i) => { const x = HISS[i + 5000]; a += (x - a) * .65; const h = x - a; b += (h - b) * .5; return (h - b) * 2.4 * Math.exp(-t * (open ? 22 : 70)); }; });
const bassNote = (m, len) => sample(`bass${m},${len.toFixed(3)}`, len, () => { const f = hz(m); let a = 0, b = 0; return t => { const c = 1 - Math.exp(-TAU * (230 + 620 * Math.exp(-t * 14)) / SR); a += ((2 * (f * t % 1) - 1) - a) * c; b += (a - b) * c; return .8 * b + .65 * Math.sin(TAU * f * t); }; });
const leadNote = (kind, m) => sample(kind + m, { arp: .5, pluck: .8, bell: 2.6 }[kind], () => { const f = hz(m), w = TAU * f; return kind === 'arp' ? t => { let s = 0; for (let h = 1; h < 8; h += 2) if (f * h < 16000) s += Math.sin(w * h * t) / h * Math.exp(-t * 5 * h); return s * Math.exp(-t * 9); } : kind === 'pluck' ? t => (Math.sin(w * t) + .11 * Math.sin(3 * w * t) + .3 * Math.sin(2 * w * t) * Math.exp(-t * 14)) * Math.exp(-t * 8) : t => (Math.sin(w * t) + .25 * Math.sin(2.76 * w * t) * Math.exp(-t * 5)) * Math.exp(-t * 2.1); });
const chime = () => sample('chime', .5, () => t => (Math.sin(TAU * 1318 * t) + .4 * Math.sin(TAU * 1976 * t)) * Math.exp(-t * 16));
const boom = () => sample('boom', 1.6, () => t => Math.sin(TAU * (50 * t + 1.5 * (1 - Math.exp(-t * 9)))) * Math.exp(-t * 2.6));
const crash = () => sample('crash', 2.4, () => { let a = 0; return (t, i) => { const x = HISS[(i * 1 + 9000) % SR]; a += (x - a) * .5; return (x - a) * Math.exp(-t * 2.1); }; });

async function renderSound(F, choice, song, offset, sfx) {
  const T = F.T, N = Math.ceil(SR * T), Off = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new Off(2, N, SR);
  const master = c.createGain(), comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = .006; comp.release.value = .18; master.connect(comp).connect(c.destination); master.gain.setValueAtTime(1, Math.max(0, T - 1.6)); master.gain.linearRampToValueAtTime(0, T - .03);
  const bus = () => { const b = c.createBuffer(2, N, SR), ch = [b.getChannelData(0), b.getChannelData(1)]; return { put(s, t, v, pan = 0) { const o = Math.round(t * SR); if (o < 0) return; const l = v * Math.min(1, 1 - pan), r = v * Math.min(1, 1 + pan), n = Math.min(s.length, N - o), [L, R] = ch; for (let i = 0; i < n; i++) { L[o + i] += s[i] * l; R[o + i] += s[i] * r; } }, to(...nodes) { const s = c.createBufferSource(); s.buffer = b; nodes.forEach(n => s.connect(n)); s.start(); } }; };
  const hissBuf = c.createBuffer(1, SR, SR); hissBuf.getChannelData(0).set(HISS);
  const sweep = q => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = hissBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.value = 300; g.gain.value = 0; s.connect(f).connect(g).connect(p).connect(master); s.start(); return { f: f.frequency, g: g.gain, p: p.pan }; };
  const fx = bus();
  if (choice === 'own' && song) { const s = c.createBufferSource(); s.buffer = song; s.loop = song.duration - offset < T; s.connect(master); s.start(0, Math.min(offset, Math.max(0, song.duration - 1))); }
  else if (TRACKS[choice]) { const K = TRACKS[choice], beat = 60 / K.bpm, st = beat / 4, bar = beat * 4, drop = F.intro, out = F.out, lift = Math.max(drop, out - bar), drums = bus(), bass = bus(), lead = bus();
    const verb = c.createConvolver(), ir = c.createBuffer(2, SR * 1.8, SR); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = HISS[(i + ch * 20011) % SR] * Math.pow(1 - i / d.length, 3); } verb.buffer = ir; const wet = c.createGain(); wet.gain.value = .2; verb.connect(wet).connect(master);
    const echo = c.createDelay(1), fb = c.createGain(), eg = c.createGain(); echo.delayTime.value = st * 3; fb.gain.value = .38; eg.gain.value = .34; echo.connect(fb).connect(echo); echo.connect(eg).connect(master);
    const duck = c.createGain(), pads = c.createBiquadFilter(); pads.type = 'lowpass'; pads.Q.value = .8; pads.connect(duck).connect(master); duck.connect(verb);
    pads.frequency.setValueAtTime(260, 0); pads.frequency.exponentialRampToValueAtTime(K.cut * 1.6, drop); pads.frequency.setValueAtTime(K.cut, drop + .01); pads.frequency.linearRampToValueAtTime(K.cut * 1.3, lift); pads.frequency.exponentialRampToValueAtTime(420, out - .02); pads.frequency.setValueAtTime(K.cut * 2.4, out);
    const phase = drop % bar, bars = Math.ceil((T + bar) / bar); // bar lines land on the first arrival
    for (let v = 1; v < 4; v++) for (const [det, pan] of [[-9, -.6], [8, .6]]) { const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = 'sawtooth'; o.detune.value = det; p.pan.value = pan; g.gain.value = 0; o.connect(g).connect(p).connect(pads); for (let b = -1; b < bars; b++) { const t = Math.max(0, phase + b * bar), m = K.chords[(b + 4) % 4][v]; if (t >= T || phase + (b + 1) * bar <= 0) continue; if (t > .06) g.gain.setTargetAtTime(0, t - .05, .015); o.frequency.setValueAtTime(hz(m), t); g.gain.setTargetAtTime(.055, t + .001, .05); } o.start(); }
    for (let b = -1; b < bars; b++) { const t0 = phase + b * bar, ch = K.chords[(b + 4) % 4], tones = ch.slice(1).concat(ch[1] + 12, ch[2] + 12);
      for (let i = 0; i < 16; i++) { const t = t0 + i * st + (K.hat === 'swing' && i % 2 ? st * .28 : 0); if (t < 0 || t >= T - .1) continue; const on = t >= drop - .01, beatOn = on && (t < lift - .01 || t >= out - .01), full = t >= out - .01;
        if (beatOn && K.kick.includes(i)) { drums.put(kick(), t, .85); duck.gain.setTargetAtTime(.42, t, .008); duck.gain.setTargetAtTime(1, t + .09, .09); }
        if (beatOn && K.snare.includes(i)) drums.put(snare(), t, .62);
        if (beatOn && K.hat !== 'none' && i % (K.hat === 'eighth' ? 2 : 1) === 0) drums.put(hat(i % 4 === 2), t, i % 4 === 2 ? .3 : .17, .15);
        const hit = K.bass === 'pulse' ? i % 2 === 0 : K.bass === 'groove' ? [0, 3, 7, 10, 14].includes(i) : i === 0; if (on && hit && (beatOn || i === 0)) bass.put(bassNote(ch[0] - 12 + (i === 14 && K.bass === 'groove' ? 12 : 0), K.bass === 'long' ? bar * .95 : st * (K.bass === 'pulse' ? 1.8 : 2.6)), t, .34);
        let m = null, v = 0; if (K.lead === 'arp' && i % 2 === 0) { m = tones[[0, 2, 1, 3, 2, 4, 1, 3][i / 2]] + 12; v = .1; } else if (K.lead === 'pluck' && [0, 3, 6, 8, 11, 14].includes(i)) { m = tones[(i + b * 2 + 10) % 5] + 12; v = .15; } else if (K.lead === 'bell' && [0, 6, 10].includes(i)) { m = tones[(i / 2 + b + 10) % 5] + 12; v = .15; }
        if (m !== null) lead.put(leadNote(K.lead, m), t, v * (on ? full ? 1.25 : 1 : .55), (i % 4 - 1.5) * .3); } }
    drums.to(master); bass.to(duck); lead.to(duck, echo);
    for (const t of [drop, out]) { fx.put(crash(), t, .16); fx.put(boom(), t, .5); }
    const rise = sweep(1.2); for (const [a, b] of [[Math.max(0, drop - 1.6), drop], [Math.max(drop + .1, out - 1.8), out]]) { rise.f.setValueAtTime(500, a); rise.f.exponentialRampToValueAtTime(6500, b); rise.g.setValueAtTime(0, a); rise.g.linearRampToValueAtTime(.17, b - .02); rise.g.linearRampToValueAtTime(0, b); } }
  if (sfx) { const w = sweep(.8); for (const s of F.seg) if (s.type === 'leg') { const mid = s.a + (s.b - s.a) * .48, air = F.S.legs[s.i].mode === 'plane'; w.f.setValueAtTime(260, s.a); w.f.exponentialRampToValueAtTime(air ? 1700 : 800, mid); w.f.exponentialRampToValueAtTime(260, s.b); w.g.setValueAtTime(0, s.a); w.g.linearRampToValueAtTime(air ? .3 : .15, mid); w.g.linearRampToValueAtTime(0, s.b); w.p.setValueAtTime(-.5, s.a); w.p.linearRampToValueAtTime(.5, s.b); } else if (s.type === 'stop') fx.put(chime(), s.a, .11); }
  fx.to(master);
  const buf = await c.startRendering(); let peak = .001; for (let ch = 0; ch < 2; ch++) for (const x of buf.getChannelData(ch)) if (x > peak) peak = x; else if (-x > peak) peak = -x; for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch), k = .89 / peak; for (let i = 0; i < d.length; i++) d[i] *= k; } return buf; }
