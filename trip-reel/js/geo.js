// Loading and decoding map data, town search, and distance maths.
const DEG = Math.PI / 180, EARTH = 6371;
const unit = (lon, lat) => { const c = Math.cos(lat * DEG); return [c * Math.cos(lon * DEG), c * Math.sin(lon * DEG), Math.sin(lat * DEG)]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const angle = (a, b) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));
function slerp(a, b, t) { const w = angle(a, b); if (w < 1e-7) return a; if (w > 3.1) b = norm([b[0], b[1], b[2] + .1]);
  const s = Math.sin(w), p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s; return norm([a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q]); }
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ı/g, 'i').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function reader(b64) { const s = atob(b64); let i = 0;
  const u = () => { let r = 0, m = 1, c; do { c = s.charCodeAt(i++); r += (c & 127) * m; m *= 128; } while (c > 127); return r; };
  return { u, s: () => { const n = u(); return n % 2 ? -(n + 1) / 2 : n / 2; } }; }

// Lines become one flat array of unit vectors plus a bounding cap per line, so off-screen ones are skipped cheaply.
function decodeLines(b64, grid) { const r = reader(b64), n = r.u(), start = new Uint32Array(n + 1), ll = []; let x = 0, y = 0;
  for (let i = 0; i < n; i++) { start[i] = ll.length / 2; for (let k = r.u(); k--;) { x += r.s(); y += r.s(); ll.push(x / grid, y / grid); } }
  start[n] = ll.length / 2; return withCaps({ n, start, ll: Float32Array.from(ll) }); }
function withCaps(L) { const m = L.ll.length / 2; L.v = new Float32Array(m * 3); L.cap = new Float32Array(L.n * 4);
  for (let i = 0; i < m; i++) L.v.set(unit(L.ll[2 * i], L.ll[2 * i + 1]), 3 * i);
  for (let i = 0; i < L.n; i++) { let c = [0, 0, 0], r = 0; for (let k = L.start[i]; k < L.start[i + 1]; k++) for (let j = 0; j < 3; j++) c[j] += L.v[3 * k + j]; c = norm(c);
    for (let k = L.start[i]; k < L.start[i + 1]; k++) r = Math.max(r, Math.acos(clamp(c[0] * L.v[3 * k] + c[1] * L.v[3 * k + 1] + c[2] * L.v[3 * k + 2], -1, 1))); L.cap.set([...c, r], 4 * i); }
  return L; }
function thin(L, tol) { // coarser copy for when the camera is far away
  const start = new Uint32Array(L.n + 1), ll = [];
  for (let i = 0; i < L.n; i++) { start[i] = ll.length / 2; let px = 1e9, py = 0; const a = L.start[i], b = L.start[i + 1];
    for (let k = a; k < b; k++) { const x = L.ll[2 * k], y = L.ll[2 * k + 1]; if (k === a || k === b - 1 || Math.abs(y - py) + Math.abs(x - px) * Math.cos(y * DEG) > tol) { ll.push(x, y); px = x; py = y; } } }
  start[L.n] = ll.length / 2; return withCaps({ n: L.n, start, ll: Float32Array.from(ll) }); }
function ringsFrom(arcs, list) { const start = [0], ll = [];
  for (const ring of list) { ring.forEach((a, j) => { const rev = a < 0, id = rev ? ~a : a, s = arcs.start[id], e = arcs.start[id + 1];
      for (let k = j ? 1 : 0; k < e - s; k++) { const p = rev ? e - 1 - k : s + k; ll.push(arcs.ll[2 * p], arcs.ll[2 * p + 1]); } }); start.push(ll.length / 2); }
  return withCaps({ n: list.length, start: Uint32Array.from(start), ll: Float32Array.from(ll) }); }
function inRing(L, i, lon, lat) { let c = false; const p = L.ll; for (let k = L.start[i], j = L.start[i + 1] - 1; k < L.start[i + 1]; j = k++) { const yi = p[2 * k + 1], yj = p[2 * j + 1];
    if (yi > lat !== yj > lat && lon < (p[2 * j] - p[2 * k]) * (lat - yi) / (yj - yi) + p[2 * k]) c = !c; } return c; }

const World = { towns: null, land: null, nets: {} };
const getJSON = async f => { const r = await fetch('data/' + f); if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); };

// Places people travel to that the town list lacks, and other names people type.
const EXTRA = [['Hunza', 36.32, 74.66, 'PK'], ['Naran', 34.909, 73.65, 'PK'], ['Fairy Meadows', 35.388, 74.578, 'PK'], ['Hallstatt', 47.562, 13.649, 'AT'], ['Santorini', 36.416, 25.432, 'GR'], ['AlUla', 26.608, 37.923, 'SA'], ['Machu Picchu', -13.163, -72.545, 'PE'], ['Petra', 30.322, 35.451, 'JO'], ['Cappadocia', 38.643, 34.829, 'TR'], ['Bali', -8.506, 115.262, 'ID'], ['Grand Canyon', 36.057, -112.14, 'US'], ['Yellowstone', 44.46, -110.828, 'US'], ['Yosemite', 37.745, -119.593, 'US'], ['Lake Como', 45.985, 9.258, 'IT'], ['Cinque Terre', 44.134, 9.684, 'IT'], ['Amalfi Coast', 40.634, 14.603, 'IT'], ['Lake Bled', 46.364, 14.095, 'SI'], ['Plitvice Lakes', 44.88, 15.616, 'HR'], ['Lofoten', 68.234, 14.568, 'NO'], ['Isle of Skye', 57.413, -6.194, 'GB'], ['Zanzibar', -6.165, 39.199, 'TZ'], ['Masai Mara', -1.49, 35.144, 'KE'], ['Sossusvlei', -24.727, 15.34, 'NA'], ['Uyuni Salt Flats', -20.133, -67.489, 'BO'], ['Mount Fuji', 35.5, 138.77, 'JP'], ['Ha Long Bay', 20.95, 107.05, 'VN'], ['Koh Samui', 9.512, 100.013, 'TH'], ['Palawan', 9.834, 118.738, 'PH'], ['Capri', 40.551, 14.243, 'IT'], ['Everest Base Camp', 28.007, 86.859, 'NP'], ['Milford Sound', -44.671, 167.926, 'NZ'], ['Uluru', -25.344, 131.037, 'AU'], ['Swat Valley', 34.773, 72.36, 'PK'], ['Oia', 36.462, 25.376, 'GR'], ['Interlaken', 46.686, 7.863, 'CH']];
const ALIAS = { nyc: 'New York City', 'new york': 'New York City', la: 'Los Angeles', sf: 'San Francisco', dc: 'Washington, D.C.', 'washington dc': 'Washington, D.C.', bangalore: 'Bengaluru', bombay: 'Mumbai', calcutta: 'Kolkata', madras: 'Chennai', munchen: 'Munich', koln: 'Cologne', koeln: 'Cologne', nurnberg: 'Nuremberg', wien: 'Vienna', praha: 'Prague', roma: 'Rome', milano: 'Milan', firenze: 'Florence', venezia: 'Venice', napoli: 'Naples', torino: 'Turin', lisboa: 'Lisbon', saranda: 'Sarandë', kruja: 'Krujë', vlora: 'Vlorë', shkodra: 'Shkodër', sevilla: 'Seville', kobenhavn: 'Copenhagen', goteborg: 'Gothenburg', warszawa: 'Warsaw', kiev: 'Kyiv', makkah: 'Mecca', madinah: 'Medina', 'ha noi': 'Hanoi', saigon: 'Ho Chi Minh City', hcmc: 'Ho Chi Minh City', quebec: 'Québec', 'quebec city': 'Québec', kl: 'Kuala Lumpur', bruxelles: 'Brussels', geneve: 'Geneva', peking: 'Beijing', bucuresti: 'Bucharest', beograd: 'Belgrade', athina: 'Athens', moskva: 'Moscow', oostende: 'Ostend', gand: 'Ghent', anvers: 'Antwerp', isb: 'Islamabad', khi: 'Karachi', lhr: 'Lahore' };

const ENGLISH = { 'Gaillimh|IE': 'Galway', 'Cill Airne|IE': 'Killarney', 'Gent|BE': 'Ghent', 'Brugge|BE': 'Bruges', 'Antwerpen|BE': 'Antwerp', 'Frankfurt am Main|DE': 'Frankfurt', 'San Sebastián / Donostia|ES': 'San Sebastián', 'Donostia / San Sebastián|ES': 'San Sebastián', 'Donostia-San Sebastián|ES': 'San Sebastián', 'Donostia|ES': 'San Sebastián', 'Aígina|GR': 'Aegina', 'Sarandë|AL': 'Sarandë', 'Luzern|CH': 'Lucerne', 'Köln|DE': 'Cologne', 'Nürnberg|DE': 'Nuremberg', 'Sevilla|ES': 'Seville', 'Göteborg|SE': 'Gothenburg', 'Genève|CH': 'Geneva' };
for (const k in ENGLISH) ALIAS[plain(k.split('|')[0])] = ENGLISH[k];

const regionNames = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; } })();
const countryName = c => ({ TR: 'Turkey', HK: 'Hong Kong', MO: 'Macau', PS: 'Palestine', MM: 'Myanmar', CG: 'Congo', CD: 'DR Congo' })[c] || (regionNames && regionNames.of(c)) || c;
const flag = c => String.fromCodePoint(...[...c].map(x => 127397 + x.charCodeAt()));

async function loadTowns() { const d = await getJSON('towns.json'), names = d.names.split('|'), r = reader(d.pts), n = names.length, T = { n, names, lon: new Float32Array(n), lat: new Float32Array(n), cc: new Array(n), pop: new Float32Array(n), v: new Float32Array(3 * n), state: {} };
  for (let i = 0; i < n; i++) { T.lon[i] = r.u() / 500 - 180; T.lat[i] = r.u() / 500 - 90; T.cc[i] = d.codes[r.u()]; T.pop[i] = 2 ** (r.u() / 8); T.v.set(unit(T.lon[i], T.lat[i]), 3 * i); }
  for (const k in d.states) { let p = 0; for (const x of d.states[k].split(' ')) T.state[p += parseInt(x, 36)] = k; }
  for (let i = 0; i < n; i++) names[i] = ENGLISH[names[i] + '|' + T.cc[i]] || names[i];
  T.key = names.map(plain); T.cells = new Map(); // 5 degree cells, biggest towns first
  for (let i = 0; i < n; i++) { const k = Math.floor((T.lat[i] + 90) / 5) * 72 + Math.floor((T.lon[i] + 180) / 5) % 72; (T.cells.get(k) || T.cells.set(k, []).get(k)).push(i); }
  T.cellList = [...T.cells].map(([k, ids]) => ({ ids, c: unit(k % 72 * 5 - 177.5, Math.floor(k / 72) * 5 - 87.5) }));
  T.countries = {}; for (const c of d.codes) T.countries[plain(countryName(c))] = c; Object.assign(T.countries, { uk: 'GB', usa: 'US', uae: 'AE', england: 'GB', scotland: 'GB', wales: 'GB', holland: 'NL', turkiye: 'TR', america: 'US', czechia: 'CZ', 'czech republic': 'CZ' });
  World.towns = T; }

const townPlace = i => { const T = World.towns; return { name: T.names[i], cc: T.cc[i], lon: +T.lon[i].toFixed(3), lat: +T.lat[i].toFixed(3), pop: Math.round(T.pop[i]), area: T.state[i] || '' }; };
const extraPlace = e => ({ name: e[0], lat: e[1], lon: e[2], cc: e[3], pop: 3000, area: '' });
function searchTowns(q, max = 7, scored = false) { const T = World.towns; if (!T) return [];
  let parts = q.split(','), cc = null, st = null; if (parts.length > 1) { const t = parts.pop().trim(); cc = T.countries[plain(t)] || null; if (!cc && /^[a-z]{2}$/i.test(t)) { st = t.toUpperCase(); if (T.countries[plain(countryName(st))]) { cc = st; } } if (!cc && !st) { const p = plain(t); const k = p && Object.keys(T.countries).find(k => k.startsWith(p)); cc = k ? T.countries[k] : null; } }
  let k = plain(parts.join(' ')); if (!k) return []; const exact = ALIAS[k] ? plain(ALIAS[k]) : k, out = [];
  const okay = i => (!cc && !st) || T.cc[i] === cc || (st && T.state[i] === st);
  for (const e of EXTRA) if (plain(e[0]).startsWith(k) && (!cc || e[3] === cc)) out.push({ s: 1e6 * (plain(e[0]) === k ? 60 : .3), p: extraPlace(e) });
  let near = 0; for (let i = 0; i < T.n; i++) { const t = T.key[i]; let s = 0; if (t === exact) s = 8; else if (t.startsWith(k)) s = near++ < 40 ? 1 : 0; else if (k.length > 3 && near < 40 && t.includes(' ' + k)) s = .05; if (s && okay(i)) out.push({ s: s * T.pop[i], p: townPlace(i) }); }
  const top = out.sort((a, b) => b.s - a.s).slice(0, max); return scored ? top : top.map(x => x.p); }

async function loadLand() { const d = await getJSON('land.json'), full = decodeLines(d.arcs, d.grid), isBorder = new Uint8Array(full.n); d.borders.forEach(i => isBorder[i] = 1);
  const level = arcs => ({ arcs, land: ringsFrom(arcs, d.land) }), lakes = decodeLines(d.lakes, d.grid);
  World.land = { isBorder, lods: [level(thin(full, .1)), level(thin(full, .025)), level(full)], lakes: [thin(lakes, .1), thin(lakes, .025), lakes], countries: d.countries, shapes: {} }; }
function countryShape(cc) { const W = World.land; if (W.shapes[cc] !== undefined) return W.shapes[cc]; let hit = null; const T = World.towns, tries = []; for (let i = 0; i < T.n && tries.length < 6; i++) if (T.cc[i] === cc) tries.push(i);
  const votes = {}; W.coarse ||= W.countries.map(c => ringsFrom(W.lods[1].arcs, c));
  for (const i of tries) W.coarse.forEach((L, c) => { let inn = false; for (let k = 0; k < L.n; k++) if (inRing(L, k, T.lon[i], T.lat[i])) inn = !inn; if (inn) votes[c] = (votes[c] || 0) + 1; });
  const best = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0]; if (best) hit = W.lods.map(l => ringsFrom(l.arcs, W.countries[best])); return W.shapes[cc] = hit; }

async function loadNet(kind) { const d = await getJSON(kind + '.json'); const L = World.nets[kind] = decodeLines(d.lines, d.grid); L.drawn = d.drawn; return L; }
