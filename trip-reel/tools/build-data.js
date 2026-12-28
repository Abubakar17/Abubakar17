// Rebuilds ../data from public sources. Not needed to run the site.
//   npm i all-the-cities world-atlas topojson-simplify shapefile
//   unzip Natural Earth's ne_10m_{roads,railroads,lakes}.zip into ./ne/<name>/   then: node build-data.js
const fs = require('fs'), path = require('path');
const shapefile = require('shapefile'), simp = require('topojson-simplify');
const OUT = process.env.OUT || path.join(__dirname, '../data'), NE = process.env.NE || './ne';

class W { constructor() { this.b = []; }
  u(n) { while (n > 127) { this.b.push(n & 127 | 128); n = Math.floor(n / 128); } this.b.push(n); }
  s(n) { this.u(n < 0 ? -2 * n - 1 : 2 * n); } }
const save = (f, o) => { const s = JSON.stringify(o); fs.writeFileSync(path.join(OUT, f), s); console.log(f, (s.length / 1e6).toFixed(2) + ' MB'); };
const b64 = w => Buffer.from(w.b).toString('base64');

// Lines on an integer grid, delta coded: [count, (dx, dy)...]; the pen carries over between lines.
function encode(lines) { const w = new W(); let x = 0, y = 0; w.u(lines.length);
  for (const l of lines) { w.u(l.length); for (const p of l) { w.s(p[0] - x); w.s(p[1] - y); x = p[0]; y = p[1]; } } return b64(w); }

function rdp(l, tol, pinned) { // Douglas-Peucker that never drops a pinned (junction) vertex
  const keep = new Uint8Array(l.length); keep[0] = keep[l.length - 1] = 1; const cuts = [0];
  for (let i = 1; i < l.length - 1; i++) if (pinned && pinned(l[i])) { keep[i] = 1; cuts.push(i); }
  cuts.push(l.length - 1); const st = []; for (let i = 1; i < cuts.length; i++) st.push([cuts[i - 1], cuts[i]]);
  while (st.length) { const [a, b] = st.pop(); let m = 0, k = 0; const A = l[a], B = l[b], cx = Math.cos(A[1] / G * Math.PI / 180);
    const dx = (B[0] - A[0]) * cx, dy = B[1] - A[1], L = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) { const px = (l[i][0] - A[0]) * cx, py = l[i][1] - A[1]; const d = L ? Math.abs(px * dy - py * dx) / L : Math.hypot(px, py); if (d > m) { m = d; k = i; } }
    if (m > tol) { keep[k] = 1; st.push([a, k], [k, b]); } }
  return l.filter((_, i) => keep[i]); }
let G = 100;

async function geoms(name) { const s = await shapefile.open(`${NE}/ne_10m_${name}/ne_10m_${name}.shp`), o = []; for (let r; !(r = await s.read()).done;) if (r.value.geometry) o.push(r.value); return o; }

async function network(name, extra) {
  G = 100; const lines = [];
  const isSea = f => /^Ferry/.test(f.properties.type || ''), all = await geoms(name); all.sort((a, b) => isSea(a) - isSea(b)); let sea = 1e9; // ferries last: used for routing, never drawn
  for (const f of all) { if (isSea(f)) sea = Math.min(sea, lines.length); const g = f.geometry, cs = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    for (const c of cs) { const l = []; for (const [x, y] of c) { const p = [Math.round(x * G), Math.round(y * G)], q = l[l.length - 1]; if (!q || q[0] !== p[0] || q[1] !== p[1]) l.push(p); } if (l.length > 1) lines.push(l); } }
  const K = p => p[0] * 100000 + p[1], use = new Map();
  lines.forEach((l, i) => { for (const p of l) { const k = K(p), s = use.get(k); if (!s) use.set(k, new Set([i])); else s.add(i); } });
  let snapped = 0; // stitch loose ends to a neighbouring line up to ~4 km away
  lines.forEach((l, i) => { for (const e of [0, l.length - 1]) { const p = l[e]; if (use.get(K(p)).size > 1) continue; let best = null, bd = 17;
      for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) { const d = dx * dx + dy * dy, q = [p[0] + dx, p[1] + dy], s = use.get(K(q)); if (d && d < bd && s && (s.size > 1 || !s.has(i))) { bd = d; best = q; } }
      if (best) { snapped++; use.get(K(best)).add(i); e ? l.push(best) : l.unshift(best); } } });
  const out = [], seen = new Set(); let drawn = 0;
  for (const [li, l] of lines.entries()) { if (li === sea) drawn = out.length; const r = rdp(l, 1.3, p => use.get(K(p)).size > 1); // drop repeated segments (parallel tracks)
    let run = [r[0]]; for (let i = 1; i < r.length; i++) { const a = K(r[i - 1]), b = K(r[i]), k = a < b ? a + '_' + b : b + '_' + a; if (seen.has(k)) { if (run.length > 1) out.push(run); run = [r[i]]; } else { seen.add(k); run.push(r[i]); } } if (run.length > 1) out.push(run); }
  console.log(name, lines.length, '->', out.length, 'lines,', out.reduce((a, l) => a + l.length, 0), 'pts,', snapped, 'snapped');
  save(name + '.json', { grid: G, drawn: drawn || out.length, lines: encode(out) });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // towns, biggest first; they are both the search index and the night lights
  let c = require('all-the-cities').filter(x => x.population >= 1000 && x.featureCode !== 'PPLX').sort((a, b) => b.population - a.population);
  const codes = [...new Set(c.map(x => x.country))], w = new W();
  for (const x of c) { const [lo, la] = x.loc.coordinates; w.u(Math.round((lo + 180) * 500)); w.u(Math.round((la + 90) * 500)); w.u(codes.indexOf(x.country)); w.u(Math.round(Math.log2(x.population) * 8)); }
  const states = {}; c.forEach((x, i) => { if (x.country === 'US') (states[x.adminCode] ||= []).push(i); });
  for (const k in states) { let p = 0; states[k] = states[k].map(i => { const d = i - p; p = i; return d.toString(36); }).join(' '); }
  save('towns.json', { codes, names: c.map(x => x.name).join('|'), pts: b64(w), states });

  // land, borders and countries share arcs
  let t = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-10m.json')));
  t = simp.simplify(simp.presimplify(t), 2e-5); t = simp.filter(t, simp.filterWeight(t, 2e-5));
  const Q = 500, arcs = t.arcs.map(a => { const o = []; for (const p of a) { const q = [Math.round(p[0] * Q), Math.round(p[1] * Q)], l = o[o.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) o.push(q); } if (o.length < 2) o.push(o[0]); return o; });
  console.log('arcs', arcs.length, arcs.reduce((a, l) => a + l.length, 0));
  const polys = g => g.type === 'Polygon' ? [g.arcs] : g.arcs || [], uses = new Uint8Array(arcs.length);
  const countries = t.objects.countries.geometries.map(g => { const r = polys(g).flat(); r.flat().forEach(a => uses[a < 0 ? ~a : a]++); return r; });
  const land = t.objects.land.geometries.flatMap(polys).flat();
  G = 500; const lakes = [];
  for (const f of await geoms('lakes')) if (f.properties.scalerank <= 6) { const g = f.geometry; for (const p of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) { const l = rdp(p[0].map(([x, y]) => [Math.round(x * G), Math.round(y * G)]), 4); if (l.length > 3) lakes.push(l); } }
  save('land.json', { grid: Q, arcs: encode(arcs), land, countries, borders: [...uses.keys()].filter(i => uses[i] > 1), lakes: encode(lakes) });
  await network('roads'); await network('railroads');
})();
