// The film: turns a list of stops into a timeline, then draws any moment of it.
const FONT = '"Sofia Sans Extra Condensed", "Arial Narrow", sans-serif', TEXT = '"Sofia Sans", system-ui, sans-serif';
const fmt = n => Math.round(n).toLocaleString('en-US');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const OUTRO = 6.5;

function tripStats(stops) { const legs = stops.slice(1).map((s, i) => ({ ...legFor(stops[i], s, s.mode), mode: s.mode, from: stops[i], to: s })), by = {}; let km = 0; for (const l of legs) { km += l.km; by[l.mode] = (by[l.mode] || 0) + l.km; }
  return { legs, km, by, countries: [...new Set(stops.filter(s => !s.pass).map(s => s.cc))], cities: new Set(stops.filter(s => !s.pass).map(s => s.lon + ',' + s.lat)).size, longest: legs.reduce((a, l) => !a || l.km > a.km ? l : a, null) }; }

function fitCam(vs, y = 960, half = 400) { let c = [0, 0, 0]; for (const v of vs) c = [c[0] + v[0], c[1] + v[1], c[2] + v[2]]; c = norm(Math.hypot(...c) < 1e-3 ? vs[0] : c);
  for (let i = 0; i < 60; i++) { let far = vs[0], d = 2; for (const v of vs) { const q = dot(v, c); if (q < d) { d = q; far = v; } } c = slerp(c, far, .5 / (i + 2)); } // drift to the middle of the outermost points
  let a = 0; for (const v of vs) a = Math.max(a, angle(v, c)); return { c, R: a > 1.05 ? half * 1.08 : clamp(half / Math.sin(Math.max(a, .001)), half * 1.08, 16000), pitch: 0, y }; }

const fitLeg = l => clamp(330 / Math.sin(Math.min(l.theta, 2.6) / 2), 500, l.to.via ? 190000 : 48000);
const pairKey = (a, b) => [a.lon + ',' + a.lat, b.lon + ',' + b.lat].sort().join('/');
// Every new place gets its moment. In a busy year, journeys already seen go by quickly, and back-and-forth runs become one shuttle.
// Where most of the year happened, when a far-off place or two would otherwise squash it.
function heartCam(S, stops, y, half) { const all = [...new Map(stops.map(s => [s.lon + ',' + s.lat, unit(s.lon, s.lat)])).values()]; let keep = all, full = fitCam(all, y, half); if (all.length < 12) return null;
  for (let i = 0; i < Math.floor(all.length * .1); i++) { const c = fitCam(keep, y, half).c; keep = keep.slice().sort((a, b) => dot(b, c) - dot(a, c)).slice(0, -1); } const h = fitCam(keep, y, half); return h.R > full.R * 1.5 ? h : null; }
function buildFilm(trip, photos, bpm) { const { stops } = trip, S = tripStats(stops), n = stops.length, L = S.legs, beat = 60 / bpm, seen = new Set(), been = new Set(), seg = [], busy = L.length > 16, grid = busy ? beat / 2 : beat;
  const first = stops.map(s => { const k = s.lon + ',' + s.lat, f = !seen.has(k); seen.add(k); return f; }), plan = [], has = i => photos.has(stops[i].id);
  const stopAt = i => { if (first[i] || has(i) || !busy) plan.push({ type: 'stop', i, w: has(i) ? 2.1 : first[i] ? 1.05 : .5, min: has(i) ? 1.1 : busy ? .5 : .45 }); };
  stopAt(0); for (let i = 0; i < L.length;) { const l = L[i], k = pairKey(l.from, l.to) + l.mode, known = been.has(k); let run = 1; while (known && L[i + run] && pairKey(L[i + run].from, L[i + run].to) + L[i + run].mode === k && !has(i + run) && !L[i + run].to.via) run++;
    if (run >= 3) { plan.push({ type: 'shuttle', i, n: run, w: Math.min(3.4, 1 + run * .2), min: Math.min(3, .9 + run * .15) }); i += run; stopAt(i); continue; }
    been.add(k); plan.push({ type: 'leg', i, w: known && busy ? .5 : clamp(1.2 + Math.log10(Math.max(l.km, 20) / 200) * .5, 1, 2.2) * (l.to.via ? 1.7 : 1), min: known && busy ? .5 : l.to.via ? 3 : busy ? .77 : .95 }); i++; stopAt(i); }
  const intro = Math.round(3.6 / beat) * beat, unitT = clamp((trip.length - intro - OUTRO) / plan.reduce((a, p) => a + p.w, 0), .4, 2.1); let t = intro;
  for (const p of plan) { const d = Math.max(Math.ceil(p.min / grid - .05), Math.round(p.w * unitT / grid)) * grid; seg.push({ ...p, a: t, b: t += d }); }
  const out = Math.ceil((t - intro) / beat - .01) * beat + intro; seg[seg.length - 1].b = out; const heart = heartCam(S, stops, 660, 430); t = out + OUTRO + (heart ? 1.8 : 0);
  // how close the camera gets: nearer for short hops, further back when the pace is quick, and no dive at all where it doesn't stop
  const near = stops.map((s, i) => { const by = [L[i - 1], L[i]].filter(Boolean), hold = seg.find(q => q.type === 'stop' && q.i === i); if (!hold) return Math.min(...by.map(fitLeg)); const d = Math.min(...by.map(l => l.theta), .2); return clamp(2200 / d, 27000, 52000) * lerp(busy ? .5 : .65, 1, clamp((hold.b - hold.a - .4) / 1.4)); });
  const u = stops.map(s => unit(s.lon, s.lat)), every = L.flatMap(l => l.pts.filter((_, i) => i % 8 === 0)).concat(u), end = fitCam(every, 660, 400);
  return { trip, S, seg, near, u, first, photos, intro, out, T: t, end, heart, wide: busy ? .5 : 1, beat }; }

const pitchOf = R => lerp(8, 40, smooth(6.2, 9.4, Math.log(R))) * DEG;
function aimAt(F, t) { const { seg, S, near, u } = F, mk = (c, R) => ({ c, R, pitch: pitchOf(R), y: 960, bearing: 0 });
  if (t < F.intro) { const k = t / F.intro, go = smooth(.52, 1, k), turn = 1 - Math.pow(1 - Math.min(1, k / .75), 3), a = F.trip.stops[0], c = unit(a.lon - 75 * (1 - turn), lerp(a.lat * .4 + 8, a.lat, turn)); return mk(c, Math.exp(lerp(Math.log(445), Math.log(near[0]), go * go * (1.6 - .6 * go)))); }
  if (t >= F.out) { const last = near.length - 1, R0 = near[last] * 1.05, k = smooth(0, 1, (t - F.out) / 1.7), h = F.heart ? smooth(2.6, 5, t - F.out) : 0, e = h ? { c: slerp(F.end.c, F.heart.c, h), R: Math.exp(lerp(Math.log(F.end.R), Math.log(F.heart.R), h)), y: 660 } : F.end, d = 1 + .035 * clamp((t - F.out - 1.4) / 5); return { c: slerp(u[last], e.c, smooth(0, .9, k)), R: Math.exp(lerp(Math.log(R0), Math.log(e.R), k)) * d, pitch: lerp(pitchOf(R0), 0, k), y: lerp(960, e.y, k), bearing: 0 }; }
  const s = seg.find(q => t < q.b) || seg[seg.length - 1], k = clamp((t - s.a) / (s.b - s.a));
  if (s.type === 'stop') return mk(u[s.i], near[s.i] * (1 + .05 * k));
  const l = S.legs[s.i], fit = fitLeg(l); if (s.type === 'shuttle') return mk(along(l.cam, .5), fit * .95);
  const Ra = near[s.i] * 1.05, Rb = near[s.i + 1], base = lerp(Math.log(Ra), Math.log(Rb), smooth(0, 1, k)), dip = Math.max(l.to.via ? -9 : 0, (Math.log(Ra) + Math.log(Rb)) / 2 - Math.log(fit)), hump = smooth(0, .42, k) * (1 - smooth(.58, 1, k));
  const cam = mk(along(l.cam, travel(k)), Math.exp(base - dip * hump)); cam.bearing = Math.sin(Math.PI * k) * (s.i % 2 ? .1 : -.1); return cam; }
// The camera's aim is worked out for the whole film, then softened so quick changes never jerk.
function camAt(F, t) { const hz = 30; if (!F.track) { const n = Math.ceil(F.T * hz) + 2, raw = Array.from({ length: n }, (_, i) => { const c = aimAt(F, i / hz); return [...c.c, Math.log(c.R), c.pitch, c.y, c.bearing]; }), W = Array.from({ length: 37 }, (_, i) => Math.exp(-(((i - 18) / (F.S.legs.length > 16 ? 7 : 4)) ** 2) / 2)), sum = W.reduce((a, b) => a + b); F.track = raw.map((_, i) => { const o = new Float64Array(7); W.forEach((w, j) => { const r = raw[clamp(i + j - 18, 0, n - 1)]; for (let q = 0; q < 7; q++) o[q] += r[q] * w / sum; }); return o; }); }
  const x = clamp(t * hz, 0, F.track.length - 1.001), i = Math.floor(x), A = F.track[i], B = F.track[i + 1], m = q => lerp(A[q], B[q], x - i); return { c: norm([m(0), m(1), m(2)]), R: Math.exp(m(3)), pitch: m(4), y: m(5), bearing: m(6) }; }
const travel = k => { k = clamp((k - .06) / .88); return k * k * k * (k * (6 * k - 15) + 10); };

function fitText(g, s, size, max, weight = 800, font = FONT) { g.font = `${weight} ${size}px ${font}`; const w = g.measureText(s).width; if (w > max) g.font = `${weight} ${size * max / w}px ${font}`; return Math.min(1, max / w) * size; }
function text(g, s, x, y, fill, align = 'center') { g.textAlign = align; g.fillStyle = fill; g.fillText(s, x, y); }
const pop = k => { k = clamp(k); return 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2); };
function scrim(g, y0, y1, a) { const b = g.createLinearGradient(0, y0, 0, y1); b.addColorStop(0, 'rgba(11,12,29,0)'); b.addColorStop(1, `rgba(11,12,29,${a})`); g.fillStyle = b; g.fillRect(0, Math.min(y0, y1), FW, Math.abs(y1 - y0)); }

function dotAt(g, V, u, rgb, size) { const p = V.at(u); if (!p.on) return; g.globalCompositeOperation = 'lighter'; g.drawImage(sprite(rgb), p.x - size * 3, p.y - size * 3, size * 6, size * 6); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, size * .55, 0, 7); g.fill(); }

function drawPhoto(g, img, p, k, tilt) { if (k <= 0) return; const w = 590, h = 640, s = pop(k); g.save(); g.globalAlpha = clamp(k * 3); g.translate(p.x, p.y - 26); g.scale(s, s); g.fillStyle = INK.paper; g.beginPath(); g.moveTo(-20, -42); g.lineTo(20, -42); g.lineTo(0, 0); g.fill(); g.translate(0, -40); g.rotate(tilt * (1.6 - .6 * clamp(k))); g.fillStyle = 'rgba(5,5,18,.4)'; rr(g, -w / 2 + 8, -h + 22, w, h, 16); g.fill(); g.fillStyle = INK.paper; rr(g, -w / 2, -h, w, h, 14); g.fill();
  const m = 18, iw = w - 2 * m, ih = h - 2 * m, a = Math.max(iw / img.width, ih / img.height), sw = iw / a, sh = ih / a; rr(g, -w / 2 + m, -h + m, iw, ih, 6); g.clip(); g.drawImage(img, (img.width - sw) / 2, (img.height - sh) * .42, sw, sh, -w / 2 + m, -h + m, iw, ih); g.restore(); }

function drawFrame(g, F, t) { const { S, seg, trip, u } = F, stops = trip.stops, cam = camAt(F, t), cur = seg.find(q => t < q.b) || seg[seg.length - 1], outK = smooth(0, 1.2, t - F.out), final = t >= F.out;
  const visited = new Map(); for (const s of seg) if (s.type === 'stop' && !stops[s.i].pass) { const a = clamp((t - s.a + .3) / .8), cc = stops[s.i].cc; if (a > (visited.get(cc) || 0)) visited.set(cc, a); }
  const V = drawMap(g, cam, visited); let km = 0, live = null;
  const drawn = new Set(); // a route travelled ten times is still drawn once
  for (const s of seg) { if (s.type === 'stop' || t < s.a) continue; const l = S.legs[s.i], k = clamp((t - s.a) / (s.b - s.a));
    if (s.type === 'shuttle') { for (let j = 0; j < s.n; j++) km += S.legs[s.i + j].km * clamp(k * s.n - j); if (k < 1) { const j = Math.min(s.n - 1, Math.floor(k * s.n)), q = smooth(0, 1, k * s.n - j); live = [S.legs[s.i + j], q, k, s.n]; } continue; }
    const p = k >= 1 ? 1 : travel(k), key = pairKey(l.from, l.to) + l.mode + (l.to.via || ''); km += l.km * p; if (k < 1) live = [l, p, k]; if (!drawn.has(key)) { drawRoute(g, V, l, p, k < 1 ? 1.15 : lerp(.5, 1, outK), k < 1 ? 1 : lerp(1, F.wide, outK)); if (k >= 1) drawn.add(key); } }
  if (t > F.intro * .7) seg.forEach(s => { if (s.type === 'stop' && t > s.a - .3) dotAt(g, V, u[s.i], '255,255,255', final ? 13 * F.wide : 16); });
  if (cur.type === 'stop' && !final && t > F.intro) for (const d of [0, .5]) { const k = ((t - cur.a) * .8 + d) % 1, p = V.at(u[cur.i]); g.strokeStyle = `rgba(245,242,255,${.6 * (1 - k)})`; g.lineWidth = 4; g.beginPath(); g.ellipse(p.x, p.y, 30 + 130 * k, (30 + 130 * k) * .78, 0, 0, 7); g.stroke(); }
  if (live) { const [l, p, k] = live; drawVehicle(g, V, l, p, .95 * smooth(0, .1, k) * (1 - smooth(.92, 1, k)), t); }
  scrim(g, 420, 0, .75); if (!final) { scrim(g, 1080, 1700, .9); g.fillStyle = 'rgba(11,12,29,.9)'; g.fillRect(0, 1700, FW, 220); }

  // city names (and photos) arrive just before the camera settles and leave as it lifts off
  if (!final || t < F.out + .4) for (const s of seg) { if (s.type !== 'stop') continue; const inn = clamp((t - s.a + .28) / .42), gone = clamp((t - s.b) / .26); if (inn <= 0 || gone >= 1) continue; const c = stops[s.i], img = F.photos.get(c.id), p = V.at(u[s.i]), e = 1 - Math.pow(1 - inn, 3);
    if (img) drawPhoto(g, img, p, Math.min(clamp((t - s.a + .2) / .5), 1 - gone), (s.i % 2 ? 1 : -1) * .035);
    g.globalAlpha = e * (1 - gone); const y = 1215 + 60 * (1 - e) - 40 * gone, name = c.label || c.name; g.shadowColor = 'rgba(8,8,24,.8)'; g.shadowBlur = 24; fitText(g, name, 210, 960); text(g, name, 540, y, INK.paper); fitText(g, countryName(c.cc), 54, 800, 600, TEXT); text(g, `${flag(c.cc)}  ${countryName(c.cc)}`, 540, y + 82, '#d6d4f7'); g.shadowBlur = 0; g.globalAlpha = 1; }

  // running total
  const hud = smooth(F.intro - .2, F.intro + .4, t) * (1 - smooth(0, .4, t - F.out)); if (hud > 0) { g.globalAlpha = hud; g.font = `800 128px ${FONT}`; const num = fmt(km), w = g.measureText(num).width, uw = 78; text(g, num, 540 - uw / 2, 1530, INK.paper); g.font = `600 48px ${TEXT}`; text(g, 'km', 540 - uw / 2 + w / 2 + 16, 1530, INK.dim, 'left');
    if (live) { const [l, , k, times] = live; g.globalAlpha = hud * smooth(0, .12, k) * (1 - smooth(.88, 1, k)); const from = l.from.label || l.from.name, to = l.to.label || l.to.name, s = times ? `${[from, to].sort().join(' and ')} ${MODES[l.mode].verb}, ${times} more times` : l.to.via ? `Around ${to} ${MODES[l.mode].verb}` : `${from} to ${to} ${MODES[l.mode].verb}`; fitText(g, s, 50, 920, 700, TEXT); g.shadowColor = 'rgba(8,8,24,.9)'; g.shadowBlur = 18; text(g, s, 540, 1392, MODES[l.mode].color); g.shadowBlur = 0; } g.globalAlpha = 1; }

  if (t < F.intro) { const a = smooth(.1, .7, t) * (1 - smooth(F.intro * .6, F.intro * .8, t)), y = 370 - 40 * (1 - smooth(.1, .9, t)); g.globalAlpha = a; fitText(g, trip.title, 270, 960, 900); text(g, trip.title, 540, y, INK.paper); g.font = `600 56px ${TEXT}`; text(g, `${plural(S.cities, 'place', 'places')}, ${plural(S.countries.length, 'country', 'countries')}`, 540, 1590, '#d6d4f7'); g.globalAlpha = 1; }
  if (final) drawSummary(g, F, V, t - F.out); }

function drawSummary(g, F, V, t) { const { S, trip } = F, rise = (d, f) => { const k = smooth(0, .55, t - d); if (k <= 0) return; g.save(); g.globalAlpha = k; g.translate(0, 34 * (1 - k)); f(); g.restore(); };
  const base = smooth(.3, 1.3, t); g.globalAlpha = base; scrim(g, 880, 1240, .97); g.fillStyle = 'rgba(11,12,29,.97)'; g.fillRect(0, 1240, FW, FH - 1240); g.globalAlpha = 1;
  rise(.7, () => { fitText(g, trip.title, 120, 900, 800); text(g, trip.title, 540, 190, INK.paper); });
  rise(1.1, () => { const k = 1 - Math.pow(1 - clamp((t - 1.1) / 1.7), 4), full = fmt(S.km); g.font = `900 300px ${FONT}`; const w = g.measureText(full).width, s = Math.min(1, 830 / (w + 100)); g.font = `900 ${300 * s}px ${FONT}`; const fw = g.measureText(full).width; g.font = `700 ${84 * s}px ${TEXT}`; const kw = g.measureText('km').width, x = 540 - (fw + 22 + kw) / 2; g.font = `900 ${300 * s}px ${FONT}`; text(g, fmt(S.km * k), x + fw, 1250, INK.paper, 'right'); g.font = `700 ${84 * s}px ${TEXT}`; text(g, 'km', x + fw + 22, 1250, INK.dim, 'left'); });
  rise(1.6, () => { g.font = `700 60px ${TEXT}`; text(g, `${plural(S.countries.length, 'country', 'countries')}, ${plural(S.cities, 'place', 'places')}`, 540, 1338, INK.paper); });
  rise(1.9, () => { const f = S.countries, per = 13, rows = []; for (let i = 0; i < Math.min(f.length, 26); i += per) rows.push(f.slice(i, i + per)); g.font = `${rows.length > 1 ? 44 : 54}px ${TEXT}, "Apple Color Emoji", "Noto Color Emoji"`; rows.forEach((r, j) => { const gap = Math.min(82, 900 / r.length); r.forEach((c, i) => text(g, flag(c), 540 + (i - (r.length - 1) / 2) * gap, 1418 + j * 58 - (rows.length > 1 ? 10 : 0), '#fff')); }); });
  const modes = Object.entries(S.by).sort((a, b) => b[1] - a[1]), W = 860, x0 = 110; // one bar, split by how you travelled
  rise(2.3, () => { const k = smooth(0, .9, t - 2.3), gap = 8, min = 14, tot = modes.reduce((s, m) => s + Math.max(m[1] / S.km, min / W), 0); let x = x0; for (const [m, v] of modes) { const w = Math.max(v / S.km, min / W) / tot * (W - gap * (modes.length - 1)) * k; g.fillStyle = MODES[m].color; rr(g, x, 1500, w, 22, Math.min(11, w / 2)); g.fill(); x += w + gap; }
    const cw = W / modes.length; modes.forEach(([m, v], i) => { const cx = x0 + cw * (i + .5); fitText(g, fmt(v), 62, cw - 22); text(g, fmt(v), cx, 1588, INK.paper); g.font = `600 34px ${TEXT}`; fitText(g, modes.length > 4 ? MODES[m].verb : `km ${MODES[m].verb}`, 34, cw - 14, 600, TEXT); text(g, modes.length > 4 ? MODES[m].verb : `km ${MODES[m].verb}`, cx, 1630, MODES[m].color); }); });
  rise(2.9, () => { const r = S.km / 40075, s = r >= .5 ? `That's ${r.toFixed(1)}× around the Earth` : S.longest && S.legs.length > 1 ? `Longest leg: ${S.longest.from.label || S.longest.from.name} to ${S.longest.to.label || S.longest.to.name}` : ''; if (s) { fitText(g, s, 42, 900, 600, TEXT); text(g, s, 540, 1712, INK.dim); } }); }

// The still map shown while you are adding places.
function drawIdle(g, stops, cam) { const S = tripStats(stops), V = drawMap(g, cam, new Map(S.countries.map(c => [c, 1]))); const wide = S.legs.length > 16 ? .5 : 1, drawn = new Set(); for (const l of S.legs) { const k = pairKey(l.from, l.to) + l.mode + (l.to.via || ''); if (!drawn.has(k)) { drawn.add(k); drawRoute(g, V, l, 1, .8, wide); } } const spots = new Map(stops.map(s => [s.lon + ',' + s.lat, s])); stops = [...spots.values()]; const boxes = [];
  stops.forEach(s => dotAt(g, V, unit(s.lon, s.lat), '255,255,255', 13 * wide)); g.font = `700 46px ${FONT}`; g.lineWidth = 8; g.strokeStyle = 'rgba(11,12,29,.75)';
  for (const s of [...stops].reverse()) { const p = V.at(unit(s.lon, s.lat)), n = s.label || s.name; if (!p.on) continue; const w = g.measureText(n).width, left = p.x + w + 30 > 1060, b = [left ? p.x - w - 24 : p.x + 20, p.y - 28, w, 44]; if (boxes.some(q => q[0] < b[0] + b[2] && q[0] + q[2] > b[0] && q[1] < b[1] + b[3] && q[1] + q[3] > b[1])) continue; boxes.push(b); g.textAlign = 'left'; g.strokeText(n, b[0], p.y + 14); text(g, n, b[0], p.y + 14, INK.paper, 'left'); } }
