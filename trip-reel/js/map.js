// Draws the night map: a tilted orthographic globe on a 2D canvas, from whole planet down to one city.
const FW = 1080, FH = 1920;
const INK = { sea: '#0f1126', land: '#20234a', coast: '#4b5196', border: 'rgba(120,128,205,.38)', lit: 'rgba(150,140,255,.17)', paper: '#f5f2ff', dim: '#a9abd6' };
const sprite = (() => { const m = {}; return rgb => m[rgb] ||= (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [o, a] of [[0, 1], [.12, .75], [.3, .26], [.6, .07], [1, 0]]) g.addColorStop(o, `rgba(${rgb},${a})`); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c; })(); })();

// cam: {c: unit vector looked at, R: globe radius in px, pitch, bearing, y: screen height of c}
function makeView(cam) { const c = cam.c, R = cam.R; let e = norm(cross([0, 0, 1], c)); if (Math.abs(c[2]) > .9999) e = [0, 1, 0]; const n = cross(c, e), cb = Math.cos(cam.bearing || 0), sb = Math.sin(cam.bearing || 0);
  const e2 = [0, 1, 2].map(i => e[i] * cb - n[i] * sb), n2 = [0, 1, 2].map(i => n[i] * cb + e[i] * sb), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const u = [0, 1, 2].map(i => cp * n2[i] + sp * c[i]), z = [0, 1, 2].map(i => cp * c[i] - sp * n2[i]), ox = FW / 2, oy = (cam.y || 960) + R * sp;
  const V = { R, e: e2, u, z, c, ox, oy, reach: Math.asin(Math.min(1, 1500 / R / cp)) + .002 };
  if (1500 / R / cp > .95) V.reach = Math.PI / 2 + cam.pitch;
  V.at = (p, h = 0) => { const k = 1 + h, x = dot(p, e2) * k, y = dot(p, u) * k, d = dot(p, z) * k; return { x: ox + R * x, y: oy - R * y, on: d > 0 || x * x + y * y > 1 }; };
  V.sees = (C, i) => { const d = C[i] * c[0] + C[i + 1] * c[1] + C[i + 2] * c[2]; return d > Math.cos(Math.min(Math.PI, V.reach + C[i + 3])); };
  return V; }

function fillRings(g, L, V) { const { R, e, u, z, ox, oy } = V, v = L.v, [e0, e1, e2] = e, [u0, u1, u2] = u, [z0, z1, z2] = z, alon = Math.atan2(-z[1], -z[0]) / DEG, alat = Math.asin(clamp(-z[2], -1, 1)) / DEG;
  for (let i = 0; i < L.n; i++) { if (!V.sees(L.cap, 4 * i)) continue; let first = true, lx = 0, ly = 0, po = 0, pend = false, qx = 0, qy = 0;
    for (let k = 3 * L.start[i], end = 3 * L.start[i + 1]; k < end; k += 3) { const a = v[k], b = v[k + 1], c = v[k + 2]; let x = a * e0 + b * e1 + c * e2, y = a * u0 + b * u1 + c * u2; if (a * z0 + b * z1 + c * z2 < 0) { const l = Math.hypot(x, y) || 1; x /= l; y /= l; } // behind the globe: slide to its edge
      x = ox + R * x; y = oy - R * y; const o = (x < -20 ? 1 : x > FW + 20 ? 2 : 0) | (y < -20 ? 4 : y > FH + 20 ? 8 : 0);
      if (first) { g.moveTo(x, y); first = false; lx = x; ly = y; } else if (o & po) { pend = true; qx = x; qy = y; continue; } else { if (pend) { g.lineTo(qx, qy); pend = false; lx = qx; ly = qy; } if (Math.abs(x - lx) + Math.abs(y - ly) > 1.2) { g.lineTo(x, y); lx = x; ly = y; } } po = o; }
    if (pend) g.lineTo(qx, qy); g.closePath();
    if (L.cap[4 * i + 3] > .35 && inRing(L, i, alon, alat)) { g.moveTo(ox + R, oy); g.arc(ox, oy, R, 0, 7); g.closePath(); } } } // ring wraps the far side
function strokeLines(g, L, V, keep) { const { R, e, u, z, ox, oy } = V, v = L.v;
  for (let i = 0; i < L.n; i++) { if (keep && !keep(i) || !V.sees(L.cap, 4 * i)) continue; let pen = false, lx = 0, ly = 0, po = 0;
    for (let q = L.start[i], end = L.start[i + 1]; q < end; q++) { const k = 3 * q, a = v[k], b = v[k + 1], c = v[k + 2]; if (a * z[0] + b * z[1] + c * z[2] < 0) { pen = false; continue; }
      const x = ox + R * (a * e[0] + b * e[1] + c * e[2]), y = oy - R * (a * u[0] + b * u[1] + c * u[2]), o = (x < -20 ? 1 : x > FW + 20 ? 2 : 0) | (y < -20 ? 4 : y > FH + 20 ? 8 : 0), seam = L.ll && q > L.start[i] && Math.abs(L.ll[2 * q]) > 179.99 && Math.abs(L.ll[2 * q - 2]) > 179.99;
      if (!pen || seam) g.moveTo(x, y); else if (o & po) g.moveTo(x, y); else if (Math.abs(x - lx) + Math.abs(y - ly) > 1.2 || q === end - 1) g.lineTo(x, y); else continue; pen = true; lx = x; ly = y; po = o; } } }

// Street-light grain for bigger towns, scattered the same way every time.
const grains = new Map();
function grain(i) { let G = grains.get(i); if (G) return G; const T = World.towns, n = Math.min(1100, Math.round(Math.sqrt(T.pop[i]) / 2.6)), km = Math.min(26, 1.3 + Math.sqrt(T.pop[i]) / 135); let s = i * 7919 + 13; const rnd = () => (s = (s * 16807 + 11) % 2147483647) / 2147483647; G = new Float32Array(n * 2);
  const arms = 5 + i % 4, turn = rnd() * 6; for (let k = 0; k < n; k++) { const r = km * Math.pow(rnd(), 1.35) * 1.25, on = rnd() < (T.pop[i] > 3e5 ? .4 : 0), t = on ? turn + Math.floor(rnd() * arms) * 6.283 / arms + (rnd() - .5) * .12 : rnd() * 6.283; G[2 * k] = r * (on ? 1.35 : 1) * Math.cos(t) / EARTH; G[2 * k + 1] = r * (on ? 1.35 : 1) * Math.sin(t) / EARTH; } grains.set(i, G); return G; }

function drawLights(g, V) { const T = World.towns; if (!T) return; const { R, e, u, z, ox, oy } = V, limit = Math.min(T.n, 2600 * Math.pow(R / 480, 1.02)), edge = Math.cos(Math.min(Math.PI, V.reach + .065)), v = T.v, close = smooth(3500, 12000, R);
  g.globalCompositeOperation = 'lighter'; const warm = sprite('255,196,128'), cool = sprite('255,226,196'), big = Math.pow(R / 480, .22);
  for (const C of T.cellList) { if (dot(C.c, V.c) < edge) continue;
    for (const i of C.ids) { if (i > limit) break; const k = 3 * i, a = v[k], b = v[k + 1], c = v[k + 2], d = a * z[0] + b * z[1] + c * z[2]; if (d < .02) continue; const x = ox + R * (a * e[0] + b * e[1] + c * e[2]), y = oy - R * (a * u[0] + b * u[1] + c * u[2]); if (x < -140 || x > FW + 140 || y < -140 || y > FH + 140) continue;
      const p = T.pop[i], fade = Math.min(1, (1 - i / limit) * 3, d * 5 + .1), s = (1.5 + Math.pow(p / 1e5, .34) * 2) * big; g.globalAlpha = fade * (p > 1e6 ? .85 : p > 1e5 ? .6 : .36);
      if (s < 6) g.drawImage(i % 5 ? warm : cool, x - s, y - s, 2 * s, 2 * s); else { g.drawImage(warm, x - s * 1.7, y - s * 1.7, s * 3.4, s * 3.4); }
      if (close > 0 && p > 50000) { const G = grain(i), n = G.length / 2, squash = Math.hypot(...[0, 1, 2].map(j => u[j] - V.c[j] * dot(u, V.c))), halo = Math.min(26, 1.3 + Math.sqrt(p) / 135) * R / EARTH * 1.5; g.globalAlpha = .3 * close; g.drawImage(warm, x - halo, y - halo * squash, 2 * halo, 2 * halo * squash); g.fillStyle = '#ffcf94'; const w = Math.max(1.5, Math.min(3.4, R / 9000));
        for (let b = 0; b < 3; b++) { g.globalAlpha = close * [.2, .42, .7][b]; g.beginPath(); for (let q = b; q < n; q += 3) g.rect(x + G[2 * q] * R, y - G[2 * q + 1] * R * squash, w, w); g.fill(); } } } }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }

const STARS = Array.from({ length: 130 }, (_, i) => [(i * 7919 % 1080), (i * 104729 % 1920), .6 + i % 5 * .35]);
function drawMap(g, cam, visited) { const V = makeView(cam), { R, ox, oy } = V, W = World.land, lod = R < 1100 ? 0 : R < 5000 ? 1 : 2; g.lineJoin = g.lineCap = 'round';
  g.fillStyle = '#0b0c1d'; g.fillRect(0, 0, FW, FH);
  if (R < 2200) { g.fillStyle = '#c9c6ff'; for (const [x, y, s] of STARS) { g.globalAlpha = .12 + s * .22; g.fillRect(x, y, s * 1.6, s * 1.6); } g.globalAlpha = 1;
    const h = g.createRadialGradient(ox, oy, R * .96, ox, oy, R * 1.22); h.addColorStop(0, 'rgba(134,128,255,.55)'); h.addColorStop(.3, 'rgba(110,104,240,.16)'); h.addColorStop(1, 'rgba(110,104,240,0)'); g.fillStyle = h; g.fillRect(0, 0, FW, FH); }
  g.fillStyle = INK.sea; g.beginPath(); if (R < 6e3) g.arc(ox, oy, R, 0, 7); else g.rect(0, 0, FW, FH); g.fill(); if (!W) { drawLights(g, V); return V; }
  g.fillStyle = INK.land; g.beginPath(); fillRings(g, W.lods[lod].land, V); g.fill('evenodd');
  if (visited) for (const [cc, a] of visited) { const s = countryShape(cc); if (!s || !a) continue; g.globalAlpha = a; g.fillStyle = INK.lit; g.beginPath(); fillRings(g, s[lod], V); g.fill('evenodd'); } g.globalAlpha = 1;
  g.fillStyle = INK.sea; g.beginPath(); fillRings(g, W.lakes[lod], V); g.fill('evenodd');
  const A = W.lods[lod].arcs; g.strokeStyle = INK.coast; g.lineWidth = R < 1100 ? 1.3 : 2; g.beginPath(); strokeLines(g, A, V, i => !W.isBorder[i]); g.stroke();
  g.strokeStyle = INK.border; g.lineWidth = R < 1100 ? 1 : 2; g.beginPath(); strokeLines(g, A, V, i => W.isBorder[i]); g.stroke();
  const net = smooth(4000, 11000, R); if (net && World.nets.roads) { g.globalAlpha = net; g.strokeStyle = 'rgba(255,206,150,.2)'; g.lineWidth = 2; g.beginPath(); strokeLines(g, World.nets.roads, V, i => i < World.nets.roads.drawn); g.stroke(); g.globalAlpha = 1; }
  if (R < 2200) { const s = g.createRadialGradient(ox - R * .35, oy - R * .4, R * .3, ox, oy, R); s.addColorStop(0, 'rgba(120,120,255,.06)'); s.addColorStop(.75, 'rgba(8,8,24,.12)'); s.addColorStop(1, 'rgba(8,8,24,.62)'); g.fillStyle = s; g.beginPath(); g.arc(ox, oy, R, 0, 7); g.fill(); }
  drawLights(g, V); return V; }

const arcLift = (leg, t) => leg.mode === 'plane' ? Math.sin(Math.PI * t) * Math.min(.13, leg.theta * .2) : 0;
function drawRoute(g, V, leg, upto, glow, wide = 1) { const P = leg.pts, n = P.length - 1, m = upto * n, M = MODES[leg.mode]; if (upto <= 0) return; g.beginPath(); let pen = false, lx = 0, ly = 0; const pts = [];
  for (let i = 0; i <= Math.ceil(m); i++) { const t = Math.min(i, m) / n, p = i <= m ? P[i] : along(P, upto), q = V.at(p, arcLift(leg, t)); if (!q.on) { pen = false; continue; } if (!pen) g.moveTo(q.x, q.y); else if (Math.abs(q.x - lx) + Math.abs(q.y - ly) > 1.5 || i >= m) g.lineTo(q.x, q.y); else continue; pen = true; lx = q.x; ly = q.y; }
  g.globalCompositeOperation = 'lighter'; for (const [w, a] of [[46, .09], [24, .17], [12, .38]]) { g.strokeStyle = `rgba(${M.rgb},${a * glow * (wide < 1 ? .5 : 1)})`; g.lineWidth = w * wide; g.stroke(); } g.globalCompositeOperation = 'source-over'; g.strokeStyle = `rgba(${M.rgb},${.35 + .65 * Math.min(1, glow)})`; g.lineWidth = 7 * wide; g.stroke(); if (wide > .6) { g.globalAlpha = .75 * Math.min(1, glow); g.strokeStyle = '#fff'; g.lineWidth = 2.4 * wide; g.stroke(); } g.globalAlpha = 1; }

// Vehicles, seen from above, nose pointing to +x.
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const SHAPES = {
  plane(g) { g.fillStyle = '#d9e4f7'; for (const s of [1, -1]) { g.beginPath(); g.moveTo(16, 0); g.lineTo(-20, 64 * s); g.lineTo(-34, 66 * s); g.lineTo(-14, 0); g.fill(); g.beginPath(); g.moveTo(-42, 0); g.lineTo(-58, 23 * s); g.lineTo(-67, 24 * s); g.lineTo(-58, 0); g.fill(); g.fillStyle = '#9fb0d0'; rr(g, -8, 24 * s - 5, 20, 10, 5); g.fill(); g.fillStyle = '#d9e4f7'; } g.fillStyle = '#fff'; g.beginPath(); g.moveTo(70, 0); g.bezierCurveTo(64, -10, 48, -10, 30, -10); g.lineTo(-40, -7); g.lineTo(-68, -2); g.lineTo(-68, 2); g.lineTo(-40, 7); g.lineTo(30, 10); g.bezierCurveTo(48, 10, 64, 10, 70, 0); g.fill(); g.fillStyle = '#22264d'; g.beginPath(); g.moveTo(58, -6); g.quadraticCurveTo(64, 0, 58, 6); g.lineTo(53, 6); g.quadraticCurveTo(57, 0, 53, -6); g.fill(); },
  car(g) { g.fillStyle = '#ffc861'; rr(g, -42, -21, 84, 42, 15); g.fill(); g.fillStyle = '#fff0cd'; rr(g, -25, -16, 42, 32, 8); g.fill(); g.fillStyle = '#22264d'; g.beginPath(); g.moveTo(14, -16); g.quadraticCurveTo(27, -13, 27, 0); g.quadraticCurveTo(27, 13, 14, 16); g.quadraticCurveTo(19, 0, 14, -16); g.fill(); rr(g, -32, -14, 8, 28, 4); g.fill(); g.fillStyle = '#ff5a5a'; g.fillRect(-42, -15, 4, 7); g.fillRect(-42, 8, 4, 7); },
  bus(g) { g.fillStyle = '#b79bff'; rr(g, -66, -22, 132, 44, 10); g.fill(); g.fillStyle = '#e8deff'; rr(g, -56, -15, 104, 30, 6); g.fill(); g.fillStyle = '#b79bff'; for (const x of [-42, -6, 28]) { rr(g, x, -9, 16, 18, 3); g.fill(); } g.fillStyle = '#22264d'; rr(g, 54, -17, 8, 34, 4); g.fill(); },
  scooter(g) { g.fillStyle = '#22264d'; rr(g, -44, -5, 20, 10, 5); g.fill(); rr(g, 28, -5, 20, 10, 5); g.fill(); g.fillStyle = '#c8f26a'; rr(g, -34, -11, 40, 22, 10); g.fill(); rr(g, 10, -13, 22, 26, 9); g.fill(); g.fillRect(-2, -8, 18, 16); g.strokeStyle = '#f5f2ff'; g.lineWidth = 5; g.beginPath(); g.moveTo(16, -25); g.lineTo(24, 0); g.lineTo(16, 25); g.stroke(); g.fillStyle = '#f5f2ff'; g.beginPath(); g.arc(-8, 0, 13, 0, 7); g.fill(); g.fillStyle = '#22264d'; g.beginPath(); g.arc(-4, 0, 6, 0, 7); g.fill(); },
  carriage(g) { g.fillStyle = '#ff7aa8'; rr(g, -33, -17, 66, 34, 7); g.fill(); g.fillStyle = '#ffd9e6'; rr(g, -27, -9, 54, 18, 5); g.fill(); },
  engine(g) { g.fillStyle = '#ff7aa8'; g.beginPath(); g.moveTo(-34, -17); g.lineTo(8, -17); g.quadraticCurveTo(42, -15, 46, 0); g.quadraticCurveTo(42, 15, 8, 17); g.lineTo(-34, 17); g.fill(); g.fillStyle = '#ffd9e6'; rr(g, -28, -9, 36, 18, 5); g.fill(); g.fillStyle = '#22264d'; g.beginPath(); g.moveTo(18, -10); g.quadraticCurveTo(33, -7, 34, 0); g.quadraticCurveTo(33, 7, 18, 10); g.quadraticCurveTo(23, 0, 18, -10); g.fill(); },
  ferry(g) { g.fillStyle = '#4fe3c4'; g.beginPath(); g.moveTo(66, 0); g.quadraticCurveTo(42, -25, 4, -25); g.lineTo(-54, -21); g.lineTo(-54, 21); g.lineTo(4, 25); g.quadraticCurveTo(42, 25, 66, 0); g.fill(); g.fillStyle = '#eafffa'; rr(g, -44, -14, 66, 28, 7); g.fill(); g.fillStyle = '#22264d'; rr(g, 11, -10, 7, 20, 3); g.fill(); g.fillStyle = '#4fe3c4'; rr(g, -30, -7, 14, 14, 7); g.fill(); },
};
function drawVehicle(g, V, leg, t, size, time) { if (size < .02) return; const P = leg.pts, L = leg.theta * V.R, step = clamp(26 / L, .0015, .2), at = s => V.at(along(P, s), arcLift(leg, clamp(s))), a0 = clamp(t - step), b0 = clamp(t + step), here = at(t); if (!here.on) return;
  const heading = (p, q) => Math.atan2(q.y - p.y, q.x - p.x), dir = heading(at(a0), at(b0)), put = (x, y, r, f, k = size) => { g.save(); g.translate(x, y); g.rotate(r); g.scale(k, k); f(g); g.restore(); };
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = .5 * size; g.drawImage(sprite(MODES[leg.mode].rgb), here.x - 150, here.y - 150, 300, 300); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  if (leg.mode === 'plane') { const s = V.at(along(P, t)); g.globalAlpha = .4; put(s.x, s.y + 14, dir, g => { g.fillStyle = '#05060f'; g.beginPath(); g.ellipse(0, 0, 62, 8, 0, 0, 7); g.ellipse(-12, 0, 12, 56, 0, 0, 7); g.fill(); }, size * .85); g.globalAlpha = 1; put(here.x, here.y, dir, SHAPES.plane); g.globalCompositeOperation = 'lighter'; if (time % 1 < .16) put(here.x, here.y, dir, g => { g.drawImage(sprite('255,90,90'), -52, -90, 48, 48); g.drawImage(sprite('110,255,170'), -52, 42, 48, 48); }); g.globalCompositeOperation = 'source-over'; return; }
  if (leg.mode === 'car' || leg.mode === 'bus' || leg.mode === 'train' || leg.mode === 'scooter') { const n = leg.mode === 'car' || leg.mode === 'scooter' ? 38 : leg.mode === 'bus' ? 62 : 42; g.globalCompositeOperation = 'lighter'; put(here.x, here.y, dir, g => { const b = g.createLinearGradient(n, 0, n + 170, 0); b.addColorStop(0, 'rgba(255,240,205,.6)'); b.addColorStop(1, 'rgba(255,240,205,0)'); g.fillStyle = b; g.beginPath(); g.moveTo(n, -12); g.lineTo(n + 170, -62); g.lineTo(n + 170, 62); g.lineTo(n, 12); g.fill(); }); g.globalCompositeOperation = 'source-over'; }
  if (leg.mode === 'train') { let prev = here, s = t, r = dir; const cars = []; for (let i = 0; i < 3; i++) { const gap = 72 * size; let k = 0; while (s > 0 && k++ < 400) { s = Math.max(0, s - .0025 * Math.min(1, 900 / L)); const q = at(s); if (Math.hypot(q.x - prev.x, q.y - prev.y) >= gap) break; } const q = at(s); if (Math.hypot(q.x - prev.x, q.y - prev.y) < gap * .7) break; cars.push([q.x, q.y, heading(q, prev)]); prev = q; } cars.reverse().forEach(c => put(...c, SHAPES.carriage)); put(here.x, here.y, dir, SHAPES.engine); return; }
  put(here.x, here.y, dir, SHAPES[leg.mode]); }
