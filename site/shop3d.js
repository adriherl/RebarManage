// 3D workshop. Everything shown is a pure function of T (step index + progress), so it can be scrubbed.
class Shop {
  constructor(el) {
    this.el = el; this.T = 0; this.follow = true; this.playing = false; this.speed = 1; this.labs = [];
    const R = this.r = new THREE.WebGLRenderer({antialias: true}); R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.outputEncoding = THREE.sRGBEncoding;
    el.append(R.domElement);
    this.sc = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(34, 1, .05, 120);
    this.sc.add(new THREE.HemisphereLight(0xffffff, 0x9aa0a8, .62));
    const L = this.sun = new THREE.DirectionalLight(0xffffff, .62); L.position.set(4, 9, 5); L.castShadow = true; L.shadow.mapSize.set(2048, 2048);
    Object.assign(L.shadow.camera, {left: -8, right: 8, top: 5, bottom: -5, near: 1, far: 25}); L.shadow.bias = -.0006; this.sc.add(L, L.target);
    const o = this.orb = new THREE.OrbitControls(this.cam, R.domElement); o.maxPolarAngle = 1.5; o.minDistance = .4; o.maxDistance = 40;
    o.addEventListener('start', () => this.setFollow(false)); o.addEventListener('change', () => this.dirty = true);
    // Rib texture for deformed bar
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#fff'; g.lineWidth = 12; g.beginPath(); g.moveTo(0, 20); g.lineTo(64, 44); g.stroke();
    this.rib = new THREE.CanvasTexture(c); this.rib.wrapS = this.rib.wrapT = THREE.RepeatWrapping;
    const m = (col, o) => new THREE.MeshStandardMaterial({color: new THREE.Color(col).convertSRGBToLinear(), roughness: .55, metalness: .25, ...o}), bar = col => m(col, {bumpMap: this.rib, bumpScale: .006, side: THREE.DoubleSide});
    this.mat = {stock: bar(0x7d8790), use: bar(0x2f7fc4), ret: bar(0x12a88f), scr: bar(0xc9511c), steel: m(0xb9c0c7), dark: m(0x3a444e), mark: m(0xffffff, {emissive: 0x666666})};
    this.table = new THREE.Mesh(new THREE.BoxGeometry(1, .12, 1), m(0xc9ced3, {metalness: 0, roughness: .9})); this.table.receiveShadow = true;
    this.rule = new THREE.Group(); this.bars = new THREE.Group();
    this.saw = new THREE.Group(); const disc = new THREE.Mesh(new THREE.CylinderGeometry(.24, .24, .014, 48), this.mat.steel); disc.rotation.z = Math.PI / 2; this.disc = disc;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .16, 24), this.mat.dark); hub.rotation.z = Math.PI / 2; const guard = new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, .07, 40, 1, false, Math.PI / 2, Math.PI), this.mat.dark); guard.rotation.z = Math.PI / 2; this.saw.add(disc, hub, guard);
    this.tools = new THREE.Group(); // one mandrel and one pushing pin for every piece that is being bent
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, .18, 10, 28), this.mat.mark); this.ring.rotation.y = Math.PI / 2;
    for (const x of [this.table, this.rule, this.bars, this.saw, this.tools, this.ring]) this.sc.add(x);
    [disc, hub, guard].forEach(x => x.castShadow = true);
    new ResizeObserver(() => this.size()).observe(el); this.size();
    const loop = t => { const dt = Math.min(.05, (t - (this.last || t)) / 1000); this.last = t; if (this.playing) { this.T = Math.min(this.N, this.T + dt * this.speed / (this.q?.steps[Math.floor(this.T)]?.k === 'bend' ? 3.6 : 2.6)); if (this.T >= this.N) this.playing = false; this.dirty = true; this.onTick?.(); } if (this.dirty && el.clientWidth) { this.dirty = false; this.draw(); } requestAnimationFrame(loop); };
    if (!window.NOLOOP) requestAnimationFrame(loop);
  }
  size() { const w = this.el.clientWidth, h = this.el.clientHeight; if (!w) return; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.theme(); }
  theme() { this.sc.background = new THREE.Color(getComputedStyle(this.el).backgroundColor); this.table.material.color.set(this.sc.background.getHSL({}).l < .4 ? 0x4a545e : 0xc9ced3).convertSRGBToLinear(); this.dirty = true; }
  setFollow(v) { if (this.follow !== v) { this.follow = v; this.dirty = true; this.onFollow?.(v); } }
  load(p) {
    const q = this.q = sequence(p), M = 1 / 1000, st = q.st; this.p = p; this.N = q.steps.length; this.T = 0; this.rad = st.dia / 2 * 2.5 * M;
    // Stock centreline with running length, base leg along +x, whole bar centred on x
    const full = path(st.dims, angsOf(st.shape, st.dims)); let run = 0; this.line = full.map((v, i) => { if (i) run += Math.hypot(v[0] - full[i - 1][0], v[1] - full[i - 1][1]); return [v[0], v[1], run]; });
    const u = usable(st); this.u = u; this.x0 = -u.len / 2;
    // Final lane for each piece, product lanes toward the viewer, offcuts at the back
    this.pc = q.sg.map((s, i) => { const g = q.groups.find(g => g.pcs.includes(i)); const pts = g ? path(g.d, g.angs) : s.bent || s.kept || p.asIs ? this.sub(s.s0, s.s1).map(v => [v[0], v[1]]) : [[0, 0], [s.len, 0]]; const ys = pts.map(v => v[1]); return {s, g, lo: Math.min(...ys), hi: Math.max(...ys)}; });
    const gap = 260, use = this.pc.filter(c => c.s.use), off = this.pc.filter(c => !c.s.use); this.pc.forEach(c => c.g && this.plan(c));
    // Lanes toward the viewer for products, at the back for offcuts. lo and hi are how far a piece reaches toward the viewer and away.
    const lanes = (lo, hi, set) => { let f = 0, b = 0; use.forEach((c, k) => { if (k) f += hi(c) + gap; set(c, f); f += lo(c); }); b = (use[0] ? hi(use[0]) : 0) + gap; off.forEach(c => { b += lo(c); set(c, -b); b += hi(c) + gap; }); return [-b, f]; };
    [this.zb, this.zf] = lanes(c => -c.lo, c => c.hi, (c, z) => c.zf = z); // finished pieces
    const [wb, wf] = lanes(c => c.g ? c.sw[3] : -c.lo, c => c.g ? -c.sw[2] : c.hi, (c, z) => c.z = z); // while bending, with room for every swing
    const xs = this.pc.flatMap(c => { if (c.g) return this.home(c, c.g.angs.map(() => 1)).map(v => v[0]); const P = this.sub(c.s.s0, c.s.s1).map(v => v[0] + this.x0), dx = !c.s.bent && !c.s.kept && !p.asIs ? this.x0 + 150 - Math.min(...P) : 0; return P.map(v => v + dx); });
    this.xa = Math.min(...xs); this.xb = Math.max(...xs);
    const bent = this.pc.filter(c => c.g), l = Math.min(-u.len / 2, this.xa, ...bent.map(c => c.sw[0])) - 500, r = Math.max(u.len / 2, this.xb, ...bent.map(c => c.sw[1])) + 500, zb = Math.min(wb, this.zb) - 400, zf = Math.max(wf, this.zf) + 500;
    this.wz = [wb, wf]; this.table.scale.set((r - l) * M, 1, (zf - zb) * M); this.table.position.set((l + r) / 2 * M, -.06 - this.rad, (zf + zb) / 2 * M);
    // Ruler along the front edge of the bar: a tick each metre from the end that cuts are measured from
    this.rule.clear(); const tm = this.mat.dark, L = st.len; for (let x = 0; x <= u.len; x += 100) { const big = x % 1000 === 0, t = new THREE.Mesh(new THREE.BoxGeometry(big ? .012 : .005, .002, big ? .16 : .07), tm); t.position.set((this.x0 + x) * M, -this.rad + .002, .16 + (big ? 0 : -.045)); this.rule.add(t); }
    this.sun.target.position.set(0, 0, 0); this.dirty = true;
  }
  sub(a, b) { const P = this.line, at = s => { let i = 1; while (i < P.length - 1 && P[i][2] < s) i++; const A = P[i - 1], B = P[i], f = (s - A[2]) / ((B[2] - A[2]) || 1); return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]; }; return [at(a), ...P.filter(v => v[2] > a + .5 && v[2] < b - .5).map(v => [v[0], v[1]]), at(b)]; }
  // ---------- bending ----------
  // The bender stands still at x = 0 in the lane of the piece. For each bend the bar is moved so that the bend mark is at the
  // mandrel, the longer side lies still along the bench, and the pin pushes the shorter side round.
  plan(c) {
    c.J = this.q.steps.filter(s => s.k === 'bend' && s.g === c.g); const {d, angs} = c.g, len = (a, b) => sum(d.slice(a, b)); c.at = angs.map((a, j) => { const dir = len(2 * j + 2) <= len(0, 2 * j + 1) ? 1 : -1; return {dir, base: dir > 0 ? 2 * j : 2 * j + 2}; });
    // Where a closed shape comes back over itself, the bar climbs slowly along its length, as a real stirrup does.
    const P = path(d, angs), s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const L = s.at(-1), mm = this.rad * 1000, Q = []; for (let i = 1; i < P.length; i++) { const n = Math.ceil((s[i] - s[i - 1]) / mm); for (let k = 0; k < n; k++) { const f = k / n; Q.push([P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f, s[i - 1] + (s[i] - s[i - 1]) * f]); } }
    const skip = Math.PI * radius(this.q.st.dia) + 4 * mm; let near = L; for (let i = 0; i < Q.length; i++) for (let k = Q.length - 1; k > i && Q[k][2] - Q[i][2] > skip; k--) if (Math.hypot(Q[k][0] - Q[i][0], Q[k][1] - Q[i][1]) < 2 * mm) near = Math.min(near, Q[k][2] - Q[i][2]);
    c.climb = near < L ? 2.15 * mm / Math.max(near, L * .2) : 0;
    const box = [1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < c.J.length; i++) for (let u = 0; u <= 1.001; u += .04) for (const v of this.pose(c, i, u).pts) { box[0] = Math.min(box[0], v[0]); box[1] = Math.max(box[1], v[0]); box[2] = Math.min(box[2], v[1]); box[3] = Math.max(box[3], v[1]); } c.sw = box;
  }
  lift(c, pts, t) { if (!c.climb) return pts; const f = sum(t) / t.length; let run = 0; return pts.map((v, i) => { if (i) run += Math.hypot(v[0] - pts[i - 1][0], v[1] - pts[i - 1][1]); return [v[0], v[1], run * c.climb * f]; }); }
  home(c, t) { const x = this.baseX(c).x; return this.lift(c, path(c.g.d, c.g.angs, t).map(v => [v[0] + x, -v[1]]), t); }
  place(c, j, t) { const {dir, base} = c.at[j], x = dir > 0 ? c.g.d[base] : 0; return this.lift(c, path(c.g.d, c.g.angs, t, base).map(v => [v[0] - x, -v[1]]), t); }
  // Move a stiff piece from A to B: slide its middle and turn it round that middle.
  move(A, B, f) {
    if (f <= 0) return A; if (f >= 1) return B; const mid = P => [sum(P.map(v => v[0])) / P.length, sum(P.map(v => v[1])) / P.length], a = mid(A), b = mid(B); let co = 0, si = 0; A.forEach((v, i) => { const x = v[0] - a[0], y = v[1] - a[1], X = B[i][0] - b[0], Y = B[i][1] - b[1]; co += x * X + y * Y; si += x * Y - y * X; });
    const w = Math.atan2(si, co) * f, C = Math.cos(w), Z = Math.sin(w), mx = a[0] + (b[0] - a[0]) * f, my = a[1] + (b[1] - a[1]) * f; return A.map((v, i) => { const x = v[0] - a[0], y = v[1] - a[1]; return [mx + x * C - y * Z, my + x * Z + y * C, (v[2] || 0) + ((B[i][2] || 0) - (v[2] || 0)) * f]; });
  }
  // Which bends exist after m bending steps. A kept hook is there from the start.
  made(c, m) { return c.g.angs.map((a, j) => j === c.g.pre || c.J.slice(0, m).some(s => s.j === j) ? 1 : 0); }
  // A piece with a kept hook as it lies on the uncut bar.
  first(c) { const l = c.g.pre === 0, b = l ? 2 : c.g.d.length - 3, x = l ? this.X(this.u.s0) : this.X(this.u.s1) - c.g.d[b]; return path(c.g.d, c.g.angs, this.made(c, 0), b).map(v => [v[0] + x, -v[1]]); }
  // Bending step i of a piece at progress u: the bar moves in, the pins come down, the bend is made, the pins go up.
  pose(c, i, u) {
    const e = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); }, {j} = c.J[i], t = this.made(c, i), from = i ? this.place(c, c.J[i - 1].j, t) : this.home(c, t), turn = e((u - .34) / .48);
    if (u < .24) return {pts: this.move(from, this.place(c, j, t), e(u / .24)), turn: 0, up: 1}; t[j] = turn; return {pts: this.place(c, j, t), turn, up: u < .5 ? 1 - e((u - .24) / .1) : e((u - .85) / .12)};
  }
  tool(i) { while (this.tools.children.length <= i) { const g = new THREE.Group(), man = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, .16, 40), this.mat.dark), pin = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, .2, 24), this.mat.steel); man.castShadow = pin.castShadow = true; g.add(man, pin); this.tools.add(g); } const [man, pin] = this.tools.children[i].children; return {g: this.tools.children[i], man, pin}; }
  tube(pts, mat) {
    const n = pts.length, K = 14, r = this.rad, pos = [], uv = [], idx = []; let run = 0;
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, nz = (b[0] - a[0]) / d; if (i) run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      for (let k = 0; k <= K; k++) { const t = k / K * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; pos.push(pts[i][0] + nx * c, (pts[i][2] || 0) + s, pts[i][1] + nz * c); uv.push(run / (r * 1.3), k / K * 2); } }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < K; k++) { const a = i * (K + 1) + k, b = a + K + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    for (const e of [0, n - 1]) { const c = pos.length / 3; pos.push(pts[e][0], pts[e][2] || 0, pts[e][1]); uv.push(0, 0); for (let k = 0; k <= K; k++) { const o = (e * (K + 1) + k) * 3; pos.push(pos[o], pos[o + 1], pos[o + 2]); uv.push(0, 0); } for (let k = 0; k < K; k++) idx.push(c, c + 1 + k, c + 2 + k); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; this.bars.add(m);
  }
  shot(k) { // camera target and distance for a step, metres
    const s = this.q.steps[Math.max(0, Math.min(this.N - 1, k))], M = 1 / 1000, hw = Math.tan(17 * RAD) * this.cam.aspect, wide = Math.max(this.u.len * M * 1.12 / 2 / hw, 3), all = Math.max((this.xb - this.xa) * M * 1.3 / 2 / hw, (this.zf - this.zb + 500) * M * 1.9, 3);
    if (s.k === 'cut') { const c = this.cutAt(s.at); return [c.x * M, c.z * M, Math.min(wide, 3.4)]; }
    if (s.k === 'bend') { const c = this.pc.find(c => c.g === s.g), {dir} = c.at[s.j], free = sum(dir > 0 ? s.g.d.slice(2 * s.j + 2) : s.g.d.slice(0, 2 * s.j + 1)); const z = this.pc.filter(o => o.g === s.g).map(o => o.z), lo = Math.min(...z), hi = Math.max(...z); return [0, (lo + hi) / 2 * M, 1.9 + Math.min(free, 3000) * M * 1.35 + (hi - lo) * M * 1.1]; }
    if (s.k === 'sort') return [(this.xa + this.xb) / 2 * M, (this.wz[0] + this.wz[1]) / 2 * M, Math.max(all, (this.wz[1] - this.wz[0] + 500) * M * 1.5)];
    if (s.k === 'take') return [0, 0, wide]; return [(this.xa + this.xb) / 2 * M, (this.zf + this.zb) / 2 * M, all];
  }
  X(s) { return this.x0 + s - this.u.s0; }
  onStraight(at) { return at > this.u.s0 - 1 && at < this.u.s1 + 1; }
  // Place and direction of the bar at a cut, also on a hook. y is the turn of the saw.
  cutAt(at) { const [a, b] = [this.sub(Math.max(0, at - 1), at)[0], this.sub(at, Math.min(this.q.st.len, at + 1)).at(-1)], c = this.sub(at, at)[0]; return {x: c[0] + this.x0, z: -c[1], y: Math.atan2(b[1] - a[1], b[0] - a[0])}; }
  // How far a piece has moved aside for finished cuts, 60 mm each: along the bar, or outward for a piece cut from a hook.
  gap(a, b, f) {
    const o = [0, 0]; for (const s of this.q.steps) { if (s.k !== 'cut') continue; const v = 60 * f(s); if (this.onStraight(s.at)) { if (s.at <= a + .1) o[0] += v; continue; }
      const l = s.at < this.u.s0; if (l ? b > s.at + .1 : a < s.at - .1) continue; const w = this.cutAt(s.at), d = l ? -1 : 1; o[0] += d * Math.cos(w.y) * v; o[1] -= d * Math.sin(w.y) * v; } return o;
  }
  baseX(c) { let b = 0; c.g.d.forEach((v, i) => { if (i % 2 === 0 && v > c.g.d[b]) b = i; }); return {b, x: this.x0 + 150 + sum(c.g.d.slice(0, b))}; }
  draw() {
    const M = 1 / 1000, q = this.q; if (!q) return; const k = Math.min(this.N - 1, Math.floor(this.T)), u = Math.min(1, this.T - k), step = q.steps[k], e = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
    this.bars.children.forEach(m => m.geometry.dispose()); this.bars.clear(); const labs = [];
    const cuts = q.steps.filter(s => s.k === 'cut'), prog = s => { const i = q.steps.indexOf(s); return i < k ? 1 : i > k ? 0 : u; }, done = cuts.filter(s => prog(s) >= .62);
    const sort = q.steps.find(s => s.k === 'sort'), so = sort ? e(prog(sort) * 1.2) : 1, end = q.steps[k].k === 'done' ? e(u * 1.6) : 0, enter = step.k === 'take' ? e(u * 1.5) : 1, sorted = so > 0;
    const T3 = pts => pts.map(v => [v[0] * M, v[1] * M, (v[2] || 0) * M]), active = [];
    if (!sorted) { // one bar on the bench, split at finished cuts
      const e0 = [0, ...done.map(s => s.at), q.st.len];
      for (let i = 0; i < e0.length - 1; i++) { const sh = this.gap(e0[i], e0[i + 1], s => done.includes(s) ? e((prog(s) - .62) / .3) : 0), one = e0.length > 2 && this.pc.find(c => Math.abs(c.s.s0 - e0[i]) < 1 && Math.abs(c.s.s1 - e0[i + 1]) < 1);
        this.tube(T3(this.sub(e0[i], e0[i + 1]).map(v => [v[0] + this.x0 + sh[0], -v[1] + sh[1] - (1 - enter) * 1500])), one ? this.colour(one) : this.mat.stock); }
    } else this.pc.forEach((c, i) => {
      const gap = this.gap(c.s.s0, c.s.s1, () => 1).map(v => v * (1 - so)), z = (c.z + (c.zf - c.z) * end) * so; let pts;
      if (c.g) {
        const {J} = c, i = J.findIndex(s => prog(s) < 1), on = i >= 0 && prog(J[i]) > 0;
        if (on) { const P = this.pose(c, i, prog(J[i])); pts = P.pts; active.push([c, J[i].j, P]); } else if (i > 0) pts = this.place(c, J[i - 1].j, this.made(c, i)); else if (i < 0) pts = this.move(this.place(c, J.at(-1).j, this.made(c, 99)), this.home(c, this.made(c, 99)), end);
        else { const h = this.home(c, this.made(c, 0)), s0 = this.X(c.s.s0) - (this.x0 + 150); pts = (c.g.pre === undefined ? h.map(v => [v[0] + s0 * (1 - so), v[1]]) : this.move(this.first(c), h, so)).map(v => [v[0] + gap[0], v[1] + gap[1], v[2]]); }
        pts = pts.map(v => [v[0], v[1] + z, v[2]]);
      }
      else { const straight = !c.s.bent && !c.s.kept && !this.p.asIs, dx = straight ? (this.x0 + 150 - Math.min(...this.sub(c.s.s0, c.s.s1).map(v => v[0] + this.x0))) * so : 0; pts = this.sub(c.s.s0, c.s.s1).map(v => [v[0] + this.x0 + gap[0] + dx, -v[1] + z + gap[1]]); }
      this.tube(T3(pts), this.colour(c));
      if ((step.k === 'done' || step.k === 'sort') && so > .9 && (step.k === 'sort' || end > .95) && this.pc.findIndex(d => d.s.use === c.s.use && Math.abs(d.s.len - c.s.len) < 1 && label(this.p, d.s) === label(this.p, c.s)) === i) { const mid = pts[Math.floor(pts.length / 2)], a = pts[0], xm = pts.length === 2 ? (a[0] + mid[0]) / 2 : mid[0]; labs.push([xm * M, .1, mid[1] * M, (c.s.use ? label(this.p, c.s) : marked(this.p, c.s) ? 'Reusable scrap' : 'Scrap') + ', ' + Math.round(c.s.len).toLocaleString('en') + ' mm']); }
    });
    // tools
    const cut = step.k === 'cut'; this.saw.visible = cut;
    const at = cut && this.cutAt(step.at), aside = cut ? cuts.filter(s => s !== step && s.at < step.at && this.onStraight(s.at)).length * .06 : 0;
    if (cut) { const y = u < .3 ? .75 - e(u / .3) * .33 : u < .62 ? .42 - (u - .3) / .32 * (.2 + this.rad * 2) : .22 + e((u - .62) / .3) * .6; this.saw.position.set(at.x * M + aside, y, at.z * M); this.saw.rotation.y = at.y; this.disc.rotation.x = this.T * 40; labs.push([at.x * M, -.02, at.z * M + .32, step.h]); }
    this.ring.visible = cut && u < .5; if (this.ring.visible) { this.ring.position.set(at.x * M + aside, 0, at.z * M); this.ring.rotation.y = Math.PI / 2 + at.y; this.ring.scale.setScalar(this.rad * 1.05); }
    this.rule.visible = !sorted; this.tools.children.forEach(g => g.visible = false);
    active.forEach(([c, j, P], i) => {
      const {g, man, pin} = this.tool(i), {dir} = c.at[j], d = c.g.d, ang = c.g.angs[j], b = d[2 * j + 1], w = Math.abs(ang) * RAD, R = b / w, side = Math.sign(ang), th = w * P.turn, rp = 42, next = d[dir > 0 ? 2 * j + 2 : 2 * j];
      // In plan the bar turns toward -z for a positive angle. The mandrel touches the inside of the bend, the pin the outside just past it.
      const reach = b * (1 - P.turn) + Math.min(150, next * .55), px = dir * (R * Math.sin(th) + reach * Math.cos(th)), pz = -side * (R - R * Math.cos(th) + reach * Math.sin(th)), off = this.rad / M + rp, y = v => (v || 0) * M - this.rad, up = P.up * .45;
      const low = P.pts.reduce((a, v) => Math.hypot(v[0], v[1]) < Math.hypot(a[0], a[1]) ? v : a)[2], ri = Math.max(10, R - this.rad / M);
      g.visible = P.up < .98; man.scale.set(ri * M, 1, ri * M); man.position.set(0, .08 - this.rad + up, (c.z - side * R) * M);
      pin.scale.set(rp * M, 1, rp * M); pin.position.set((px + dir * Math.sin(th) * off) * M, .1 + y(low) + up, (c.z + pz + side * Math.cos(th) * off) * M);
      if (active.every(([o]) => (o.z - c.z) * side <= 0)) labs.push([0, -this.rad, (c.z + side * (R + 260)) * M, `${step.g.code}: ${Math.round(Math.abs(ang) * P.turn)}° of ${Math.abs(ang)}°`]);
    });
    if (this.follow) { const a = this.shot(k - 1), b = this.shot(k), f = k ? e(u / .25) : 1, v = a.map((x, i) => x + (b[i] - x) * f), d = v[2]; this.orb.target.set(v[0], 0, v[1]); this.cam.position.set(v[0] + d * .07, d * .62, v[1] + d * .77); this.cam.lookAt(this.orb.target); }
    this.r.render(this.sc, this.cam); this.label(labs);
  }
  colour(c) { return c.s.use ? this.mat.use : marked(this.p, c.s) ? this.mat.ret : this.mat.scr; }
  label(list) {
    while (this.labs.length < list.length) { const d = document.createElement('div'); d.className = 'lab'; this.el.append(d); this.labs.push(d); }
    const w = this.el.clientWidth, h = this.el.clientHeight, put = [];
    this.labs.forEach((d, i) => { const l = list[i]; d.hidden = !l; if (!l) return; d.textContent = l[3]; const v = new THREE.Vector3(l[0], l[1], l[2]).project(this.cam), dw = d.offsetWidth; const x = Math.max(4, Math.min(w - dw - 4, (v.x + 1) / 2 * w - dw / 2)); let y = (1 - v.y) / 2 * h - 26; while (put.some(p => Math.abs(p[1] - y) < 25 && x < p[0] + p[2] && p[0] < x + dw)) y += 25; d.hidden = v.z > 1 || y > h - 20 || y < -10; put.push([x, y, dw]); d.style.transform = `translate(${x}px,${y}px)`; });
  }
}
