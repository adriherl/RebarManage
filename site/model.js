// Data model: stock (surplus bars), plan (utilization patterns) and everything derived from them.
const RAD = Math.PI / 180;
// Unit weight by diameter, kg per metre
const DATA = {uw: {10: .617, 13: 1.042, 16: 1.578, 19: 2.226, 22: 2.984, 25: 3.853, 29: 5.185, 32: 6.313, 36: 7.99, 40: 9.865}};
const ANG = {E: [], A: [90], C: [90, 90], R: [90, -90], S6: [98.37], K1: [82, 82], K6: [75, -75], V2: [135, 90, 135], B: [135, 90, 90, 90, 135]};
const BASE = JSON.parse(JSON.stringify(ANG)); // the standard shapes
const NAME = {E: 'Straight', A: 'One hook (A)', C: 'U bar (C)', R: 'Z bar (R)', S6: 'Angled end (S6)', K1: 'Bent bar (K1)', K6: 'Cranked bar (K6)', B: 'Stirrup (B)', V2: 'Tie (V2)', H: 'Link (H)'};
const LET = [...'abcdefghijklmnopqrstuvwxyz']; for (const a of LET.slice(0, 26)) for (const b of LET.slice(0, 26)) LET.push(a + b);
const nameOf = k => S.names?.[k] ?? (NAME[k] || '');
const isBase = k => !!BASE[k] && ANG[k]?.join() === BASE[k].join();
// Bend angles of a real bar. Without a matching definition, every bend is drawn as 90 degrees.
const angsOf = (k, dims) => ANG[k]?.length === (dims.length - 1) / 2 ? ANG[k] : Array((dims.length - 1) / 2).fill(90);
const uw = d => DATA.uw[d] ?? d * d * 0.006165;            // kg per metre
const kg = (d, len, n = 1) => uw(d) * len * n / 1000;
// Centreline bend radius. D36 and D40 follow the arc lengths on the shop drawing (256 and 345 mm).
const radius = d => d === 36 ? 256 / (90 * RAD) : d === 40 ? 345 / (90 * RAD) : (d <= 25 ? 3.5 : 4.5) * d;
const arc = (d, a) => Math.round(radius(d) * Math.abs(a) * RAD);
const hook = d => d === 36 ? 619 : d === 40 ? 560 : 12 * d;
const sum = a => a.reduce((x, y) => x + y, 0);

const LISTS = ['stock', 'needs', 'plan', 'drawings'];
const blank = () => ({stock: [], plan: [], drawings: [], needs: [], log: [], auto: true, legs: {}, shapes: {}, names: {}, sample: {}, removed: [], price: 0, scrapP: 0, good: {}, n: 1});
let S = blank();
// Shapes the user defined live in S.shapes as a list of bend angles, and join the built-in ones.
function syncShapes() { S.shapes ??= {}; S.names ??= {}; S.sample ??= {}; S.removed ??= []; for (const k in ANG) delete ANG[k]; for (const k in BASE) if (!S.removed.includes(k)) ANG[k] = BASE[k].slice(); Object.assign(ANG, S.shapes); }
syncShapes();
const past = [];
function save() { cloud.queue(); } // cloud.js sends the changes to the database
function change(fn) { past.push(JSON.stringify(S)); if (past.length > 40) past.shift(); fn(); syncShapes(); save(); }

const stock = id => S.stock.find(s => s.id === id);
const usedBars = (id, plan = S.plan) => sum(plan.filter(p => p.src === id).map(p => p.bars));
const left = s => s.qty - usedBars(s.id);

// Leg lengths a, b, c... of a bar. exact is false when only shape and total length are known.
function legs(shape, len, dia, code) {
  const k = code && S.legs[code], a = ANG[shape];
  if (k && Math.abs(sum(k) - len) < 3 && (!a || k.length === 2 * a.length + 1)) return {d: k, exact: true};
  if (!a || !a.length) return {d: [len], exact: shape === 'E'};
  const b = a.map(x => arc(dia, x)); let h, d, exact = false;
  if (a.length > 1 && (!isBase(shape) || (a.length > 2 && shape !== 'B'))) { const n = a.length + 1, w = (len - sum(b)) / n; d = []; for (let i = 0; i < n; i++) { d.push(Math.round(w)); if (b[i]) d.push(b[i]); } d[d.length - 1] = len - sum(d.slice(0, -1)); }
  else if (shape === 'A' && isBase('A')) { h = dia === 36 && /^C4-1/.test(code || '') ? 219 : hook(dia); d = [len - b[0] - h, b[0], h]; exact = /^(W3-17|C4-1)-/.test(code || '') && dia === 36; }
  else if (shape === 'B') { const k = 6 * dia, w = (len - sum(b) - 2 * k) / 4; d = [k, b[0], w, b[1], w, b[2], w, b[3], w, b[4], k]; d = d.map(Math.round); d[10] = len - sum(d.slice(0, 10)); }
  else if (a.length === 1) d = [hook(dia), b[0], len - b[0] - hook(dia)];
  else { h = shape === 'K1' ? Math.round((len - sum(b)) * .36) : shape === 'K6' ? Math.round((len - sum(b)) * .2) : hook(dia); d = [h, b[0], len - sum(b) - 2 * h, b[1], h]; }
  return {d, exact};
}
// The straight part of a stock bar that can be cut: a bent end is cut off, never straightened.
function usable(st) {
  let i = 0; st.dims.forEach((v, k) => { if (k % 2 === 0 && v > st.dims[i]) i = k; });
  const s0 = sum(st.dims.slice(0, i)); return {i, s0, s1: s0 + st.dims[i], len: st.dims[i]};
}
// ---------- keeping a hook that is already there ----------
// The hooks at the ends of a stock bar: a single bend with one leg after the straight part.
function hooksOf(s) {
  const a = ANG[s.shape], d = s.dims; if (!a || d.length < 3 || d.length !== 2 * a.length + 1) return []; const {i} = usable(s), out = [];
  if (i === 2) out.push({side: 'l', a: a[0], b: d[1], h: d[0]}); if (i === d.length - 3) out.push({side: 'r', a: a.at(-1), b: d.at(-2), h: d.at(-1)}); return out;
}
// How a needed bar can use such a hook: same angle and radius, and a leg that is not longer. A bar may be turned round or over.
function useHook(k, shape, d) {
  const a = ANG[shape]; if (!a?.length || d.length !== 2 * a.length + 1 || d.some(v => v < 0)) return null; const n = a.length;
  return [['start', 0, d[0], d[1]], ['end', n - 1, d.at(-1), d.at(-2)]].filter(([, j, h, b]) => Math.abs(Math.abs(a[j]) - Math.abs(k.a)) < .5 && Math.abs(b - k.b) < 2 && h <= k.h + .5).sort((x, y) => y[2] - x[2]).map(([out, j, h, b]) => ({side: k.side, out, j, h, b}))[0] || null;
}
// Pieces r (shape, dims, len) from one bar s, with as many hooks kept as fit.
function perBar(s, r) {
  const L = usable(s).len + .5, K = hooksOf(s).map(k => useHook(k, r.shape, r.dims)).filter(Boolean), best = {n: Math.floor(L / r.len), kept: 0}; let free = L;
  K.forEach((k, i) => { free -= r.len - k.h - k.b; if (free < 0) return; const n = i + 1 + Math.floor(free / r.len); if (n >= best.n) Object.assign(best, {n, kept: i + 1}); }); return best;
}
// Give the hooks of the stock bar to pieces of this pattern that need one. The piece that uses the most of the hook goes first.
function keepHooks(p, dims) {
  const s = stock(p.src); if (!p.cuts || p.keep || p.done > 0 || !s || rets(p).some(id => usedBars(id))) return false; const keep = [];
  for (const k of hooksOf(s)) {
    const o = p.cuts.map((c, i) => { const to = p.to.map((t, x) => Math.abs(t[3] - c) < 1.5 ? x : -1).filter(x => x >= 0); if (to.length !== 1 || keep.some(q => q.cut === i)) return null; const t = p.to[to[0]], u = useHook(k, t[4], dims || legs(t[4], t[3], s.dia, t[0]).d); return u && {...u, cut: i, to: to[0]}; }).filter(Boolean).sort((x, y) => y.h - x.h)[0];
    if (o) keep.push(o);
  }
  if (!keep.length) return false; p.keep = keep;
  const all = sum(p.cuts.map(c => (ANG[p.to.find(t => Math.abs(t[3] - c) < 1.5)?.[4]] || []).length)); p.op = 'Cut, keep the existing hook' + (all > keep.length ? ', then bend the rest' : '');
  syncBack(p);
  return true;
}
// Can a piece of this pattern change shape without a new match? Yes if the cuts also fit without the hooks and nothing is made yet.
const stays = p => p.cuts && (!p.keep || (!(p.done > 0) && !rets(p).some(id => usedBars(id)) && sum(p.cuts) <= usable(stock(p.src)).len + .5));
// Choose the hooks again after a shape has changed.
function redoHooks(p) {
  if (!p.keep) return void keepHooks(p); delete p.keep;
  p.op = 'Cut from the straight leg' + (p.to.some(t => t[4] !== 'E') ? ', then bend' : ''); if (!keepHooks(p)) syncBack(p);
}
function keepAll() { let n = 0; for (const p of S.plan) if (keepHooks(p)) n += p.bars; return n; }
// Where every cut falls on one stock bar, and what each piece becomes.
function segs(p, st = stock(p.src)) {
  const L = st.len, out = [], put = (s0, s1, o) => s1 - s0 > .5 && out.push({s0, s1, len: s1 - s0, ...o});
  const waste = (s0, s1, dims, angs = []) => put(s0, s1, {use: false, dims: dims || [s1 - s0], angs, bent: !!dims});
  if (p.asIs) { put(0, L, {use: true, t: [0]}); return out; }
  if (p.trim) { waste(0, p.trim[0]); put(p.trim[0], L - p.trim[1], {use: true, t: [0], kept: true}); waste(L - p.trim[1], L); return out; }
  const u = usable(st), d = st.dims, ang = angsOf(st.shape, d); let x = u.s0;
  const kl = p.keep?.find(k => k.side === 'l'), kr = p.keep?.find(k => k.side === 'r'), hold = k => ({use: true, t: [k.to], hook: k, kept: (ANG[p.to[k.to][4]] || []).length < 2}), run = k => p.cuts[k.cut] - k.h - k.b;
  if (kl) { const a = u.s0 - kl.b - kl.h; waste(0, a); x = u.s0 + run(kl); put(a, x, hold(kl)); }
  else if (u.s0 && !p.split && (kr || u.i === d.length - 1)) { // what is left over stays on the bent end: no cut that only divides scrap
    x = u.s1 - sum(p.cuts) + (kr ? p.cuts[kr.cut] - run(kr) : 0); waste(0, x, [...d.slice(0, u.i), x - u.s0], ang.slice(0, u.i / 2));
  }
  else if (u.s0) waste(0, u.s0, [...d.slice(0, u.i), 0], ang.slice(0, u.i / 2));
  for (const [i, c] of p.cuts.entries()) { if (kl?.cut === i || kr?.cut === i) continue; const t = p.to.map((v, i) => Math.abs(v[3] - c) < 1.5 ? i : -1).filter(i => i >= 0); put(x, x + c, {use: true, t}); x += c; }
  if (kr) { const a = u.s1 - run(kr), z = u.s1 + kr.b + kr.h; waste(x, a); put(a, z, hold(kr)); waste(z, L); return out; }
  const off = u.s1 - x, end = d.slice(u.i + 1);
  if (!end.length) waste(x, L);
  else if (p.split) { waste(x, u.s1); waste(u.s1, L, [0, ...end], ang.slice(u.i / 2)); }
  else waste(x, L, [Math.round(off), ...end], ang.slice(u.i / 2));
  return out;
}
const wastes = p => segs(p).filter(s => !s.use);
// ---------- scrap and what the user marked as reusable ----------
// The user decides which scrap is reusable. A mark holds for every piece of one kind: same surplus bar, same legs.
const cutDims = w => w.dims.map(v => Math.round(v)), rets = p => [].concat(p.ret || []); // ret: the stock rows made from the scrap of this pattern
const kindKey = (s, dims) => [s.code, s.dia, Math.round(s.len), dims.join('-')].join('|'), scrapKey = (p, w) => kindKey(stock(p.src), cutDims(w));
const marked = (p, w) => !w.use && !!S.good[scrapKey(p, w)];
const backOf = (p, w) => w.use ? undefined : rets(p).map(stock).find(b => b && b.dims.join() === cutDims(w).join());
const kinds = p => { const m = new Map(); for (const w of wastes(p)) { const k = cutDims(w).join(), o = m.get(k); if (o) o.n++; else m.set(k, {w, n: 1}); } return [...m.values()]; };
const twin = a => Object.keys(ANG).find(k => ANG[k].length === a.length && ANG[k].every((x, i) => Math.abs(x - a[i]) < .01));
const freeName = () => { let i = 1; while (ANG['X' + i]) i++; return 'X' + i; };
const scrapShape = w => twin(w.angs) || twin(w.angs.map(v => -v)) || '';
// Put the marked scrap of a pattern into surplus.
function giveBack(p) {
  const s = stock(p.src); let g = 0;
  for (const {w, n} of kinds(p)) {
    if (!marked(p, w) || backOf(p, w)) continue; let shape = scrapShape(w);
    if (!shape) { shape = freeName(); S.shapes[shape] = w.angs.slice(); S.sample[shape] = cutDims(w); S.names[shape] = 'From scrap'; syncShapes(); }
    const id = 'R' + (++S.n), dims = cutDims(w); p.ret = [...rets(p), id]; g += p.bars * n;
    S.stock.push({id, code: s.code.replace(/ offcut$/, '') + ' offcut', dia: s.dia, shape, len: sum(dims), qty: p.bars * n, thread: false, dims, from: 'Reusable scrap', cycle: s.cycle + 1, parent: p.id});
  }
  return g;
}
const returnMarked = () => sum(S.plan.map(giveBack));
// Take unused scrap of a pattern out of surplus again: all of it, or only the rows that test accepts.
function dropBack(p, test = () => true) {
  const gone = rets(p).filter(id => !usedBars(id) && (!stock(id) || test(stock(id)))); if (!gone.length) return; S.stock = S.stock.filter(s => !gone.includes(s.id));
  p.ret = rets(p).filter(id => !gone.includes(id)); if (!p.ret.length) { delete p.ret; delete p.split; }
}
// The cuts of a pattern changed: its rows in surplus must follow.
function syncBack(p) { if (!p.ret) return; const k = kinds(p).map(o => cutDims(o.w).join()); dropBack(p, b => !k.includes(b.dims.join())); giveBack(p); }
function markScrap(keys, on) {
  for (const k of keys) if (on) S.good[k] = 1; else delete S.good[k];
  if (!on) for (const p of S.plan) dropBack(p, b => keys.includes(kindKey(stock(p.src), b.dims)));
}
// Projects from before the user decided: scrap that went back by itself is only kept where the plan already uses it.
// split: the straight part and the bent end of the scrap were cut apart. Only kept where the plan already uses such a piece.
const oldOp = 'Cut off bent end, cut straight leg', inUse = p => rets(p).some(id => usedBars(id));
const oldPlan = () => S.plan.some(p => typeof p.ret === 'string' || (p.split !== undefined && !inUse(p)) || p.op.startsWith(oldOp));
function tidyReturns() {
  let n = 0; for (const p of [...S.plan]) { if (typeof p.ret !== 'string') continue; const b = stock(p.ret); if (!b || !usedBars(b.id)) { n += b?.qty || 0; dropBack(p); continue; } p.ret = [b.id]; p.split = true; const w = wastes(p).find(w => cutDims(w).join() === b.dims.join()); if (w) S.good[scrapKey(p, w)] = 1; }
  for (const p of S.plan) {
    p.op = p.op.replace(oldOp, 'Cut from the straight leg'); if (p.split === undefined || inUse(p)) continue;
    const was = kinds(p).filter(o => marked(p, o.w)).map(o => scrapKey(p, o.w)); delete p.split; const now = kinds(p).map(o => scrapKey(p, o.w));
    if (was.some(k => !now.includes(k))) for (const o of kinds(p)) if (o.w.bent) S.good[scrapKey(p, o.w)] = 1;
    syncBack(p); giveBack(p);
  }
  const live = new Set(S.plan.flatMap(p => kinds(p).map(o => scrapKey(p, o.w)))); for (const k in S.good) if (!live.has(k)) delete S.good[k];
  return n;
}
const label = (p, s) => s.use ? [...new Set(s.t.map(i => p.to[i][0]))].join(', ') : '';

// Every kind of scrap: pieces with the same length and shape from the same bar are one entry, marked as reusable or not.
function scraps() {
  const out = new Map();
  for (const p of S.plan) {
    const src = stock(p.src); if (!src) continue;
    for (const {w, n} of kinds(p)) {
      const key = scrapKey(p, w), b = backOf(p, w), qty = p.bars * n, o = out.get(key) || {key, p, src, w, dims: cutDims(w), shape: scrapShape(w), dia: src.dia, len: w.len, qty: 0, free: 0, good: marked(p, w), back: [], used: []};
      o.qty += qty; o.free += b ? left(b) : qty; if (b) { o.back.push(b); o.good = true; o.used.push(...S.plan.filter(x => x.src === b.id)); } out.set(key, o);
    }
  }
  return [...out.values()];
}
// Received bars with pieces left, and why the rest of the plan cannot use them. Reusable scrap is listed by scraps().
function idleBars() {
  const need = S.needs.filter(n => openQty(n) > 0).sort((a, b) => a.len - b.len), num = v => Math.round(v).toLocaleString('en');
  return S.stock.filter(s => !s.parent && left(s) > 0).map(s => {
    const L = need.filter(n => n.dia === s.dia), len = usable(s).len, fit = L.filter(n => perBar(s, {...n, dims: n.dims || legs(n.shape, n.len, n.dia, n.code).d}).n).pop(); let why;
    if (!L.length) why = `The plan needs no more D${s.dia} bars.`;
    else if (s.shape !== 'E' && s.dims.length === 1) why = `Its shape ${s.shape} is not defined yet, so the straight length is unknown.`;
    else if (fit) why = `Long enough for ${fit.code}, which is still open. Press Find a use.`;
    else why = `Too short. The shortest open D${s.dia} bar is ${L[0].code}, ${num(L[0].len)} mm, which is ${num(L[0].len - len)} mm longer${L[0].len * .96 <= len ? ". Using it needs the engineer's approval." : '.'}`;
    return {s, n: left(s), w: kg(s.dia, s.len, left(s)), len, why};
  });
}
function totals() {
  // scr is everything left over from cutting that is not used again. mark is the part of it that the user marked as reusable.
  const o = {sur: 0, use: 0, mark: 0, scr: 0, idle: 0, again: 0, done: 0, dia: {}, el: {}, op: {}, cyc: {}};
  const D = d => o.dia[d] ??= {use: 0, scr: 0, idle: 0}, C = c => o.cyc[c] ??= {sur: 0, use: 0, ret: 0, scr: 0, idle: 0};
  for (const s of S.stock) {
    const w = kg(s.dia, s.len, s.qty), i = kg(s.dia, s.len, left(s));
    if (s.cycle === 1) o.sur += w; C(s.cycle).sur += w; C(s.cycle).idle += i; if (s.parent) { o.scr += i; o.mark += i; D(s.dia).scr += i; } else { o.idle += i; D(s.dia).idle += i; }
  }
  for (const p of S.plan) {
    const s = stock(p.src);
    for (const t of p.to) { const w = kg(s.dia, t[3], t[2]); o.use += w; D(s.dia).use += w; C(s.cycle).use += w; o.el[t[1]] = (o.el[t[1]] || 0) + w; o.op[p.op] = (o.op[p.op] || 0) + w; o.done += w * (p.done || 0) / p.bars; if (s.cycle > 1) o.again += w; }
    for (const w of wastes(p)) { const m = kg(s.dia, w.len, p.bars), b = backOf(p, w); C(s.cycle)[b ? 'ret' : 'scr'] += m; if (!b) { o.scr += m; D(s.dia).scr += m; } }
  }
  return o;
}

// Can this bar be made from surplus? r: {code, dia, shape, len, dims, qty}. pool: [{s, n}] bars still free.
function check(r, pool) {
  const out = {lines: [], got: 0, near: null, why: ''}, same = pool.filter(x => x.s.dia === r.dia && x.n > 0);
  const opts = [];
  for (const x of same) {
    const s = x.s, u = usable(s);
    if (s.shape === r.shape && Math.abs(s.len - r.len) < 1 && s.dims.every((v, i) => Math.abs(v - r.dims[i]) < 2)) { opts.push({x, n: 1, waste: 0, rank: -1, p: {asIs: true, op: 'Use as is'}}); continue; }
    const seq = r.shape === 'A' && s.shape === 'A' && Math.abs(s.dims[1] - r.dims[1]) < 2 && s.dims[0] >= r.dims[0] && s.dims[2] >= r.dims[2];
    if (seq) opts.push({x, n: 1, waste: s.len - r.len, p: {trim: [s.dims[0] - r.dims[0], s.dims[2] - r.dims[2]], op: 'Same shape, shortened'}});
    if (s.shape !== 'E' && s.dims.length === 1) { out.unknown = s.shape; continue; } // bent, but its legs are not known
    const {n, kept} = perBar(s, r), ends = (s.dims.length - 1) / 2;
    // Least waste first. A bend to make, or a bent end thrown away, counts as much as 150 mm of waste.
    if (n) opts.push({x, n, waste: (s.len - n * r.len + 150 * Math.max(0, ends - kept) + 150 * (n * (ANG[r.shape] || []).length - kept)) / n, op: (s.shape === 'E' ? 'Cut' : 'Cut from the straight leg') + (r.shape === 'E' ? (s.shape === 'E' ? ' only' : '') : ', then bend')});
    else if (u.len >= r.len * .96 && (!out.near || u.len > out.near.len)) out.near = {s, len: u.len, by: r.len - u.len, n: x.n};
  }
  opts.sort((a, b) => (a.waste + (a.rank || 0)) - (b.waste + (b.rank || 0)) || b.x.s.cycle - a.x.s.cycle);
  let need = r.qty;
  const line = (o, bars, per) => { out.lines.push({src: o.x.s.id, bars, op: o.p?.op || o.op, ...(o.p || {cuts: Array(per).fill(r.len)}), to: [[r.code, r.el, bars * per, r.len, r.shape]]}); if (r.dims.length > 1 && !o.p) keepHooks(out.lines.at(-1), r.dims); o.x.n -= bars; need -= bars * per; };
  for (const o of opts) {
    if (need <= 0) break;
    const full = Math.min(o.x.n, Math.floor(need / o.n)); if (full) line(o, full, o.n);
    if (need > 0 && need < o.n && o.x.n > 0) line(o, 1, need);
  }
  out.got = r.qty - need;
  if (!same.length) out.why = `No D${r.dia} surplus is free.`;
  else if (!opts.length && same.every(x => x.s.shape !== 'E' && x.s.dims.length === 1)) out.why = `The free D${r.dia} bars have shape ${out.unknown}, which is not defined yet.`;
  else if (!opts.length) { const m = Math.max(...same.filter(x => x.s.shape === 'E' || x.s.dims.length > 1).map(x => usable(x.s).len)); out.why = `Too long. The longest free straight D${r.dia} length is ${m.toLocaleString('en')} mm, ${(r.len - m).toLocaleString('en')} mm short.`; }
  else if (need > 0) out.why = `Only ${out.got} of ${r.qty} can be made before the suitable bars run out.`;
  return out;
}

// ---------- automatic run ----------
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
// Pieces of a needed bar that are not covered yet. Bars from the first plan count unless the list was already net of them.
function openQty(n) {
  let g = 0; for (const p of S.plan) for (const t of p.to) if (p.need ? p.need === n.id : !n.net && same(t[0], n.code) && t[1] === n.el && Math.abs(t[3] - n.len) < 3) g += t[2];
  return Math.max(0, n.qty - g);
}
// Bars taken out of the plan by a shape change are matched before other open bars: id to rank.
let first = {};
// Put marked scrap into surplus, match open bars longest first, and repeat until nothing changes.
function run() {
  const out = {bars: 0, pats: 0, ret: 0, hooks: keepAll()};
  for (let k = 0; k < 12; k++) {
    out.ret += returnMarked();
    const pool = S.stock.map(s => ({s, n: left(s)})).filter(x => x.n > 0); let added = 0;
    const list = S.needs.filter(n => !n.hold).map(n => ({n, q: openQty(n)})).filter(x => x.q > 0)
      .sort((a, b) => (first[b.n.id] || 0) - (first[a.n.id] || 0) || b.n.len - a.n.len);
    for (const {n, q} of list) {
      const g = n.dims ? {d: n.dims, exact: true} : legs(n.shape, n.len, n.dia, n.code), c = g.d.some(v => v < 0) ? {lines: [], why: 'Too short for this shape.'} : check({...n, dims: g.d, qty: q}, pool);
      n.why = c.why; n.near = c.near ? `${c.near.s.code} is ${Math.round(c.near.by)} mm short; needs the engineer's approval.` : '';
      for (const l of c.lines) { if (n.dims?.length > 1) S.legs[n.code] = n.dims; S.plan.push({...l, id: 'U' + String(++S.n).padStart(3, '0'), done: 0, need: n.id}); added++; out.pats++; out.bars += l.to[0][2]; }
    }
    if (!added) break;
  }
  first = {};
  return out;
}

// ---------- changing a shape ----------
// Leg lengths given corner to corner (one per leg) become straight parts and bend arcs with the same total.
function fromCorners(L, angs, dia) { const b = angs.map(a => arc(dia, a)), d = []; L.forEach((v, i) => { d.push(v - (b[i - 1] || 0) / 2 - (b[i] || 0) / 2); if (i < b.length) d.push(b[i]); }); return d; }
// A pattern together with every pattern cut from its returned offcut.
function family(ps) { const out = new Set(), go = p => { if (out.has(p)) return; out.add(p); S.plan.filter(q => rets(p).includes(q.src)).forEach(go); }; ps.forEach(go); return [...out]; }
// Take patterns out of the plan and put their bars back on the needed list.
function unplan(ps) {
  for (const p of ps) {
    S.plan = S.plan.filter(q => q !== p); S.stock = S.stock.filter(s => !rets(p).includes(s.id)); if (p.need) { first[p.need] = 1; continue; }
    const dia = p.dia; for (const t of p.to) { const n = S.needs.find(n => same(n.code, t[0]) && n.el === t[1] && Math.abs(n.len - t[3]) < 3); if (n) { if (n.net) n.qty += t[2]; first[n.id] = 1; } else S.needs.push({id: 'Q' + (++S.n), code: t[0], el: t[1], dia, shape: t[4], len: t[3], qty: t[2], net: true}), first['Q' + S.n] = 1; }
  }
}
const isBar = (x, code, len) => same(x.code, code) && Math.abs(x.len - len) < 3;
// kind 'stock': one surplus row. kind 'bar': every piece with this code and length. Returns an error text or ''.
function reshape(kind, k, v) {
  const s = kind === 'stock' && stock(k.id), hit = S.plan.filter(p => s ? p.src === s.id : p.to.some(t => isBar({code: t[0], len: t[3]}, k.code, k.len)));
  const needs = s ? [] : S.needs.filter(n => isBar(n, k.code, k.len));
  const inPlace = !s && Math.abs(v.len - k.len) < 1 && hit.every(stays), all = inPlace ? [] : family(hit);
  first = {}; if (all.some(p => p.done > 0)) return 'Some of these bars are already marked as completed. Set their completed count to 0 on the Cutting and bending page first.';
  all.forEach(p => p.dia = stock(p.src).dia); unplan(all);
  if (s) { Object.assign(s, {shape: v.shape, dims: v.dims, len: v.len}); }
  else {
    S.legs[k.code] = v.dims; S.needs.filter(n => needs.includes(n) || isBar(n, k.code, k.len)).forEach(n => { Object.assign(n, {shape: v.shape, dims: v.dims, len: v.len, hold: false}); first[n.id] = 2; });
    if (inPlace) hit.forEach(p => { p.to.forEach(t => { if (isBar({code: t[0], len: t[3]}, k.code, k.len)) { t[4] = v.shape; t[3] = v.len; } }); const bent = p.to.some(t => t[4] !== 'E'), st = stock(p.src); p.asIs = false; p.op = st.shape === 'E' ? bent ? 'Cut, then bend' : segs(p).length > 1 ? 'Cut only' : 'Use as is' : 'Cut from the straight leg' + (bent ? ', then bend' : ''); if (p.op === 'Use as is') p.asIs = true; if (st.shape !== 'E') redoHooks(p); });
  }
  return '';
}

// ---------- shape library ----------
// Same total length with new bends: the arcs change and the longest leg takes up the difference.
function rebend(dims, len, dia, a) {
  if (!dims || dims.length !== 2 * a.length + 1 || dims.length < 3) return null;
  const d = dims.slice(); a.forEach((x, i) => d[2 * i + 1] = arc(dia, x)); let k = 0; d.forEach((v, i) => { if (i % 2 === 0 && v > d[k]) k = i; }); d[k] += len - sum(d); return d[k] > 0 ? d : null;
}
const usesOf = k => S.stock.filter(s => s.shape === k).length + new Set([...S.needs.filter(n => n.shape === k).map(n => n.code + n.len), ...S.plan.flatMap(p => p.to).filter(t => t[4] === k).map(t => t[0] + t[3])]).size;
// Define a shape, or change old into name with other bends. Returns an error text or ''.
function setShape(old, name, a, sample, text) {
  const was = old && ANG[old], differs = old && (!was || was.join() !== a.join()), stocks = differs ? S.stock.filter(s => s.shape === old) : [];
  first = {};
  if (differs) {
    const hit = family(S.plan.filter(p => stocks.some(s => s.id === p.src) || (!stays(p) && p.to.some(t => t[4] === old)))); if (hit.some(p => p.done > 0)) return 'Some bars with this shape are already marked as completed. Set their completed count to 0 on the Cutting and bending page first.';
    hit.forEach(p => p.dia = stock(p.src).dia); unplan(hit);
    const fix = (code, len, dia) => { const d = rebend(S.legs[code], len, dia, a); if (d) S.legs[code] = d; else delete S.legs[code]; };
    for (const p of S.plan) for (const t of p.to) if (t[4] === old) fix(t[0], t[3], stock(p.src).dia);
    for (const n of S.needs) if (n.shape === old) { fix(n.code, n.len, n.dia); n.dims = rebend(n.dims, n.len, n.dia, a); }
  }
  if (old && old !== name) { delete S.shapes[old]; delete S.sample[old]; delete S.names[old]; if (BASE[old]) S.removed.push(old); [...S.stock, ...S.needs].forEach(x => { if (x.shape === old) x.shape = name; }); S.plan.forEach(p => p.to.forEach(t => { if (t[4] === old) t[4] = name; })); }
  S.shapes[name] = a.slice(); S.sample[name] = sample; S.names[name] = text; S.removed = S.removed.filter(k => k !== name); syncShapes();
  if (differs) for (const p of S.plan) if (p.keep && p.to.some(t => t[4] === name)) redoHooks(p);
  for (const s of stocks) { const d = rebend(s.dims, s.len, s.dia, a) || legs(name, s.len, s.dia).d; s.dims = d.every(v => v >= 0) ? d : [s.len]; }
  return '';
}
function dropShape(k) { delete S.shapes[k]; delete S.sample[k]; delete S.names[k]; if (BASE[k] && !S.removed.includes(k)) S.removed.push(k); syncShapes(); }

// 2D centreline. dims alternate straight, arc, straight. t[i] is how far bend i is made (0 to 1).
function path(dims, angs, t, base) {
  let b = base ?? 0; if (base === undefined) dims.forEach((v, i) => { if (i % 2 === 0 && v > dims[b]) b = i; });
  const walk = (x, y, h, i, dir) => {
    const pts = []; const go = l => { x += l * Math.cos(h); y += l * Math.sin(h); pts.push([x, y]); };
    for (let k = i; dir > 0 ? k < dims.length : k >= 0; k += dir) {
      if (k % 2 === 0) { if (dims[k] > 0) go(dims[k]); continue; }
      const q = (k - 1) / 2, a = angs[q] * RAD * dir, f = t ? t[q] : 1, len = dims[k];
      if (f > 0) { const m = 10, st = a * f / m, c = len * f / m; for (let j = 0; j < m; j++) { h += st / 2; go(c); h += st / 2; } }
      if (f < 1) go(len * (1 - f));
    }
    return pts;
  };
  return [...walk(0, 0, Math.PI, b - 1, -1).reverse(), [0, 0], [dims[b], 0], ...walk(dims[b], 0, 0, b + 1, 1)];
}
const pathD = (pts, f = v => v) => 'M' + pts.map(p => f(p).map(v => v.toFixed(1)).join(' ')).join('L');
function fit(pts, w, h, pad, flip) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => -p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((w - 2 * pad) / (x1 - x0 || 1), (h - 2 * pad) / (y1 - y0 || 1));
  return p => { const x = (p[0] - (x0 + x1) / 2) * k; return [w / 2 + (flip ? -x : x), h / 2 + (-p[1] - (y0 + y1) / 2) * k]; };
}
// Small shape symbol: legs are compressed so a short hook stays visible beside a long leg.
const squash = (dims, r = 3) => dims.map((v, i) => i % 2 ? r : v <= 0 ? 0 : Math.max(7, Math.min(34, Math.sqrt(v) * .45)));
function glyph(shape, dims, own) {
  let a = own?.length ? own : ANG[shape]; if (!a && (!dims || dims.length < 3)) return `<svg class="g" viewBox="0 0 50 36" aria-label="Shape ${String(shape).replace(/[^\w-]/g, '')}, not defined"><rect x="8" y="5" width="34" height="26" fill="none" stroke="currentColor" stroke-dasharray="3 3"/><text x="25" y="23" text-anchor="middle" font-size="13" fill="currentColor">${String(shape).replace(/[^\w-]/g, '').slice(0, 3)}?</text></svg>`; if (!a) a = [];
  if (dims && dims.length !== 2 * a.length + 1) a = Array((dims.length - 1) / 2).fill(90);
  const pts = path(squash(a.length ? (dims?.length === 2 * a.length + 1 && dims) || (S.sample?.[shape]?.length === 2 * a.length + 1 && S.sample[shape]) || legs(shape, 4000, 25).d : [100]), a);
  return `<svg class="g" viewBox="0 0 50 36" aria-label="${String(shape).replace(/[^\w-]/g, '')}"><path d="${pathD(pts, fit(pts, 50, 36, 6, a.length === 1))}"/></svg>`;
}

// The ordered shop sequence for one pattern, shared by the step list and the 3D view.
function sequence(p) {
  const st = stock(p.src), sg = segs(p), f = v => Math.round(v).toLocaleString('en'), steps = [];
  steps.push({k: 'take', h: 'Take one bar', x: `${st.code}, D${st.dia}, ${f(st.len)} mm, ${kg(st.dia, st.len).toFixed(1)} kg. ${st.thread ? 'Threaded end.' : 'Plain ends.'}`});
  sg.slice(0, -1).forEach((s, i) => {
    const n = sg[i + 1], last = i === sg.length - 2; let x = s.use ? `Gives ${label(p, s)}, ${f(s.len)} mm${s.hook ? ', with the existing hook' : ''}.` : s.bent ? `Takes off the bent end${s.dims.at(-1) > 0 ? ' with the unused length' : ''}, ${f(s.len)} mm in one piece.` : n.hook?.side === 'l' ? `Shortens the hook by ${f(s.len)} mm.` : s.s0 ? `Leaves ${f(s.len)} mm of straight bar.` : `Takes ${f(s.len)} mm off the end.`;
    if (last) x += n.use ? ` The rest is ${label(p, n)}, ${f(n.len)} mm${n.hook ? ', with the existing hook' : ''}.` : s.hook?.side === 'r' ? ` This shortens the hook by ${f(n.len)} mm.` : n.bent ? ` The bent end${n.dims[0] > 0 ? ' with the unused length' : ''}, ${f(n.len)} mm, is left in one piece.` : ` ${f(n.len)} mm is left over.`;
    steps.push({k: 'cut', at: s.s1, h: `Cut at ${f(s.s1)} mm`, x});
  });
  const groups = [];
  sg.forEach((s, i) => {
    if (!s.use) return; const t = p.to[s.t[0]], a = ANG[t[4]] || [];
    if (s.kept || p.asIs || !a.length) return;
    let g = groups.find(g => g.code === t[0] && g.side === s.hook?.side); if (g) return g.pcs.push(i);
    g = {code: t[0], shape: t[4], angs: a, ...legs(t[4], t[3], st.dia, t[0]), pcs: [i]};
    if (s.hook) { // turn the drawing round and over until its hook lies like the one on the bar
      const l = s.hook.side === 'l', k = hooksOf(st).find(k => k.side === s.hook.side); g.side = s.hook.side; if ((s.hook.out === 'start') !== l) { g.d = g.d.slice().reverse(); g.angs = a.slice().reverse().map(v => -v); }
      g.pre = l ? 0 : a.length - 1; if (k && Math.sign(k.a) !== Math.sign(g.angs[g.pre])) g.angs = g.angs.map(v => -v);
    }
    groups.push(g);
  });
  if (sg.length > 1) steps.push({k: 'sort', h: 'Separate the pieces', x: sg.some(s => marked(p, s)) ? 'Set the reusable scrap aside and mark its length.' : 'What is left goes to the scrap bin.'});
  for (const g of groups) g.angs.forEach((a, j) => j !== g.pre && steps.push({k: 'bend', g, j, h: `Bend ${g.code}${g.angs.length > 1 ? `, bend ${j + 1} of ${g.angs.length}` : ''}`, x: `Mark at ${f(sum(g.d.slice(0, 2 * j + 1)))} mm. Turn ${Math.abs(a)}° round a ${f(2 * g.d[2 * j + 1] / (Math.abs(a) * RAD) - st.dia)} mm mandrel.`}));
  steps.push({k: 'done', h: 'Tag and store', x: 'Tag each piece with its bar code and drawing.'});
  return {st, sg, steps, groups};
}
