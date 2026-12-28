// Works out the path of each leg: great circles in the air, real roads and railways on the ground.
const MODES = {
  plane: { label: 'Plane', verb: 'by plane', color: '#8fe3ff', rgb: '143,227,255' },
  train: { label: 'Train', verb: 'by train', color: '#ff7aa8', rgb: '255,122,168', net: 'railroads' },
  car: { label: 'Car', verb: 'by car', color: '#ffc861', rgb: '255,200,97', net: 'roads' },
  bus: { label: 'Bus', verb: 'by bus', color: '#b79bff', rgb: '183,155,255', net: 'roads' },
  scooter: { label: 'Scooter', verb: 'by scooter', color: '#c8f26a', rgb: '200,242,106', net: 'roads' },
  ferry: { label: 'Boat', verb: 'by boat', color: '#4fe3c4', rgb: '79,227,196' },
};
function graph(kind) { const L = World.nets[kind]; if (!L || L.g) return L && L.g; // one node per distinct vertex
  const id = new Map(), n = L.ll.length / 2, node = new Uint32Array(n), pts = [], K = (x, y) => Math.round((x + 180) * 100) * 20000 + Math.round((y + 90) * 100);
  for (let i = 0; i < n; i++) { const k = K(L.ll[2 * i], L.ll[2 * i + 1]); let v = id.get(k); if (v === undefined) { v = pts.length; id.set(k, v); pts.push(i); } node[i] = v; }
  const N = pts.length, v = new Float32Array(3 * N), ea = [], eb = [], ew = []; pts.forEach((i, k) => v.set(L.v.subarray(3 * i, 3 * i + 3), 3 * k));
  const dist = (a, b) => Math.hypot(v[3 * a] - v[3 * b], v[3 * a + 1] - v[3 * b + 1], v[3 * a + 2] - v[3 * b + 2]) * EARTH, deg = new Uint16Array(N);
  const add = (a, b, w) => { ea.push(a); eb.push(b); ew.push(w); deg[a]++; deg[b]++; };
  for (let l = 0; l < L.n; l++) for (let i = L.start[l] + 1; i < L.start[l + 1]; i++) add(node[i - 1], node[i], dist(node[i - 1], node[i]));
  const cells = new Map(), cell = i => Math.floor((L.ll[2 * i] + 180) * 5) * 1000 + Math.floor((L.ll[2 * i + 1] + 90) * 5); pts.forEach((i, k) => { const c = cell(i); (cells.get(c) || cells.set(c, []).get(c)).push(k); });
  const near = (lon, lat, r, f) => { const x = Math.floor((lon + 180) * 5), y = Math.floor((lat + 90) * 5), wx = Math.ceil(r / Math.max(.2, Math.cos(lat * DEG))); for (let i = -wx; i <= wx; i++) for (let j = -r; j <= r; j++) (cells.get((x + i) * 1000 + y + j) || []).forEach(f); };
  for (let k = 0; k < N; k++) if (deg[k] === 1) { let b = -1, bd = 12; near(L.ll[2 * pts[k]], L.ll[2 * pts[k] + 1], 1, q => { if (q === k) return; const d = dist(k, q); if (d < bd && !(ea.length && deg[q] === 1 && d < .01)) { bd = d; b = q; } }); if (b >= 0) add(k, b, bd * 2.5); }
  const off = new Uint32Array(N + 1); for (const a of ea) off[a + 1]++; for (const b of eb) off[b + 1]++; for (let i = 0; i < N; i++) off[i + 1] += off[i];
  const to = new Uint32Array(ea.length * 2), w = new Float32Array(ea.length * 2), at = off.slice(); ea.forEach((a, i) => { const b = eb[i]; to[at[a]] = b; w[at[a]++] = ew[i]; to[at[b]] = a; w[at[b]++] = ew[i]; });
  return L.g = { N, v, off, to, w, near }; }

function groundPath(kind, A, B) { const g = graph(kind); if (!g) return null; const a = unit(A.lon, A.lat), b = unit(B.lon, B.lat), { v } = g, H = k => Math.hypot(v[3 * k] - b[0], v[3 * k + 1] - b[1], v[3 * k + 2] - b[2]) * EARTH;
  const ends = P => { const u = unit(P.lon, P.lat), o = []; g.near(P.lon, P.lat, 3, k => o.push([Math.hypot(v[3 * k] - u[0], v[3 * k + 1] - u[1], v[3 * k + 2] - u[2]) * EARTH, k])); return o.sort((x, y) => x[0] - y[0]).slice(0, 12); };
  const S = ends(A), E = new Map(ends(B).map(([d, k]) => [k, d])); if (!S.length || !E.size) return null;
  const best = new Float32Array(g.N).fill(Infinity), prev = new Int32Array(g.N).fill(-1), hk = [], hv = []; let goal = -1, goalCost = Infinity;
  const push = (f, k) => { let i = hk.length; hk.push(f); hv.push(k); while (i) { const p = i - 1 >> 1; if (hk[p] <= f) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = f; hv[i] = k; };
  const pop = () => { const k = hv[0], f = hk.pop(), x = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= f) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = f; hv[i] = x; } return k; };
  for (const [d, k] of S) { best[k] = d * 1.6; push(best[k] + H(k), k); }
  while (hk.length && hk[0] < goalCost) { const k = pop(), c = best[k]; if (E.has(k)) { const t = c + E.get(k) * 1.6; if (t < goalCost) { goalCost = t; goal = k; } } for (let e = g.off[k]; e < g.off[k + 1]; e++) { const q = g.to[e], n = c + g.w[e]; if (n < best[q] - 1e-4) { best[q] = n; prev[q] = k; push(n + H(q), q); } } }
  if (goal < 0) return null; const o = [b]; for (let k = goal; k >= 0; k = prev[k]) o.push([v[3 * k], v[3 * k + 1], v[3 * k + 2]]); o.push(a); return o.reverse(); }

const lengthOf = p => { let s = 0; for (let i = 1; i < p.length; i++) s += angle(p[i - 1], p[i]); return s; };
function even(p, n) { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + angle(p[i - 1], p[i])); const L = c[c.length - 1], o = []; let j = 1; for (let i = 0; i <= n; i++) { const s = L * i / n; while (j < p.length - 1 && c[j] < s) j++; const d = c[j] - c[j - 1]; o.push(d > 0 ? slerp(p[j - 1], p[j], clamp((s - c[j - 1]) / d)) : p[j]); } return o; }
const blur = (p, r) => p.map((_, i) => { const w = Math.min(r, i, p.length - 1 - i), s = [0, 0, 0]; for (let k = i - w; k <= i + w; k++) for (let j = 0; j < 3; j++) s[j] += p[k][j]; return norm(s); });
function arcBetween(a, b, bow, n) { const side = norm(cross(a, b)), th = angle(a, b), o = []; for (let i = 0; i <= n; i++) { const t = i / n, p = slerp(a, b, t), k = bow * th * Math.sin(Math.PI * t); o.push(norm([p[0] + side[0] * k, p[1] + side[1] * k, p[2] + side[2] * k])); } return o; }

const legCache = new Map();
// {pts, cam (steadier line for the camera), km, theta, real}
function legFor(A, B, mode) { const key = [A.lon, A.lat, B.lon, B.lat, mode, !!World.nets[MODES[mode].net], B.via || ''].join(); if (legCache.has(key)) return legCache.get(key);
  if (B.via) { // a round tour through a few points, such as a lap of an island
    const w = [A, ...B.via.map(([lon, lat]) => ({ lon, lat })), B].map(p => unit(p.lon, p.lat)), raw = even(w, 240), pts = blur(raw, 12), leg = { pts, cam: pts.map(() => fitCam(w).c), km: B.viaKm || lengthOf(w) * EARTH * 1.25, theta: 2 * Math.max(...w.map(p => angle(p, fitCam(w).c))), real: false }; legCache.set(key, leg); return leg; }
  const a = unit(A.lon, A.lat), b = unit(B.lon, B.lat), theta = Math.max(angle(a, b), 1e-5), net = MODES[mode].net; let pts, km = theta * EARTH, real = mode === 'plane';
  if (net) { const p = theta * EARTH < 5000 && theta * EARTH > 12 ? groundPath(net, A, B) : null, L = p && lengthOf(p); if (p && L < theta * 2.2 + .008) { pts = blur(even(p, 400), 2); km = L * EARTH * (net === 'roads' ? 1.07 : 1); real = true; } else km *= 1.25; }
  if (!pts) pts = mode === 'plane' ? arcBetween(a, b, 0, 160) : arcBetween(a, b, .07, 160);
  const leg = { pts, cam: blur(pts, Math.round(pts.length * .09)), km, theta, real }; if (legCache.size > 300) legCache.clear(); legCache.set(key, leg); return leg; }
const along = (p, t) => { const x = clamp(t) * (p.length - 1), i = Math.min(p.length - 2, Math.floor(x)); return slerp(p[i], p[i + 1], x - i); };
