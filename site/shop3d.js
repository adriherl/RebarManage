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
    this.man = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, .16, 40), this.mat.dark); this.pin = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .2, 24), this.mat.steel);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, .18, 10, 28), this.mat.mark); this.ring.rotation.y = Math.PI / 2;
    for (const x of [this.table, this.rule, this.bars, this.saw, this.man, this.pin, this.ring]) this.sc.add(x);
    [disc, hub, guard, this.man, this.pin].forEach(x => x.castShadow = true);
    new ResizeObserver(() => this.size()).observe(el); this.size();
    const loop = t => { const dt = Math.min(.05, (t - (this.last || t)) / 1000); this.last = t; if (this.playing) { this.T = Math.min(this.N, this.T + dt * this.speed / 2.6); if (this.T >= this.N) this.playing = false; this.dirty = true; this.onTick?.(); } if (this.dirty && el.clientWidth) { this.dirty = false; this.draw(); } requestAnimationFrame(loop); };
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
    let front = 0; const use = this.pc.filter(c => c.s.use), gap = 260;
    use.forEach((c, k) => { if (k) front += c.hi + gap; c.z = front; front += -c.lo; });
    let back = (use[0] ? use[0].hi : 0) + gap; this.pc.filter(c => !c.s.use).forEach(c => { back += -c.lo; c.z = -back; back += c.hi + gap; });
    // x range of everything once it is sorted into lanes
    const xs = this.pc.flatMap(c => { if (c.g) { const o = this.baseX(c).x; return path(c.g.d, c.g.angs).map(v => v[0] + o); } const P = this.sub(c.s.s0, c.s.s1).map(v => v[0] + this.x0), dx = !c.s.bent && !c.s.kept && !p.asIs ? this.x0 + 150 - Math.min(...P) : 0; return P.map(v => v + dx); });
    this.xa = Math.min(...xs); this.xb = Math.max(...xs);
    this.zf = front; this.zb = -back; this.span = st.len;
    const ext = Math.max(...this.pc.map(c => c.hi)), W = u.len + 1600, D = front + back + 900; this.table.scale.set(W * M, 1, D * M); this.table.position.set(0, -.06 - this.rad, (front - back) / 2 * M);
    // Ruler along the front edge of the bar: a tick each metre from the end that cuts are measured from
    this.rule.clear(); const tm = this.mat.dark, L = st.len; for (let x = 0; x <= u.len; x += 100) { const big = x % 1000 === 0, t = new THREE.Mesh(new THREE.BoxGeometry(big ? .012 : .005, .002, big ? .16 : .07), tm); t.position.set((this.x0 + x) * M, -this.rad + .002, .16 + (big ? 0 : -.045)); this.rule.add(t); }
    this.sun.target.position.set(0, 0, 0); this.dirty = true;
  }
  sub(a, b) { const P = this.line, at = s => { let i = 1; while (i < P.length - 1 && P[i][2] < s) i++; const A = P[i - 1], B = P[i], f = (s - A[2]) / ((B[2] - A[2]) || 1); return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]; }; return [at(a), ...P.filter(v => v[2] > a + .5 && v[2] < b - .5).map(v => [v[0], v[1]]), at(b)]; }
  tube(pts, mat) {
    const n = pts.length, K = 14, r = this.rad, pos = [], uv = [], idx = []; let run = 0;
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, nz = (b[0] - a[0]) / d; if (i) run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      for (let k = 0; k <= K; k++) { const t = k / K * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; pos.push(pts[i][0] + nx * c, s, pts[i][1] + nz * c); uv.push(run / (r * 1.3), k / K * 2); } }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < K; k++) { const a = i * (K + 1) + k, b = a + K + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    for (const e of [0, n - 1]) { const c = pos.length / 3; pos.push(pts[e][0], 0, pts[e][1]); uv.push(0, 0); for (let k = 0; k < K; k++) idx.push(c, e * (K + 1) + k, e * (K + 1) + k + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; this.bars.add(m);
  }
  shot(k) { // camera target and distance for a step, metres
    const s = this.q.steps[Math.max(0, Math.min(this.N - 1, k))], M = 1 / 1000, hw = Math.tan(17 * RAD) * this.cam.aspect, wide = Math.max(this.u.len * M * 1.12 / 2 / hw, 3), all = Math.max((this.xb - this.xa) * M * 1.3 / 2 / hw, (this.zf - this.zb + 500) * M * 1.9, 3);
    if (s.k === 'cut') return [this.X(s.at) * M, 0, Math.min(wide, 3.4)];
    if (s.k === 'bend') { const c = this.pc.find(c => c.g === s.g), a = this.anchor(c, s.j), d = Math.max(...s.g.d.filter((v, i) => i % 2 === 0 && v < Math.max(...s.g.d))); return [a[0] * M, (c.z) * M, Math.min(all, 2.4 + d * M * 1.6)]; }
    if (s.k === 'take') return [0, 0, wide]; return [(this.xa + this.xb) / 2 * M, (this.zf + this.zb) / 2 * M, all];
  }
  X(s) { return this.x0 + s - this.u.s0; }
  baseX(c) { let b = 0; c.g.d.forEach((v, i) => { if (i % 2 === 0 && v > c.g.d[b]) b = i; }); return {b, x: this.x0 + 150 + sum(c.g.d.slice(0, b))}; }
  anchor(c, j) { const {b, x} = this.baseX(c); return [(2 * j + 1 < b ? x : x + c.g.d[b]), 2 * j + 1 < b]; }
  draw() {
    const M = 1 / 1000, q = this.q; if (!q) return; const k = Math.min(this.N - 1, Math.floor(this.T)), u = Math.min(1, this.T - k), step = q.steps[k], e = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
    this.bars.children.forEach(m => m.geometry.dispose()); this.bars.clear(); const labs = [];
    const cuts = q.steps.filter(s => s.k === 'cut'), prog = s => { const i = q.steps.indexOf(s); return i < k ? 1 : i > k ? 0 : u; }, done = cuts.filter(s => prog(s) >= .62);
    const sort = q.steps.find(s => s.k === 'sort'), so = sort ? e(prog(sort) * 1.2) : 1, enter = step.k === 'take' ? e(u * 1.5) : 1, sorted = so > 0;
    const T3 = pts => pts.map(v => [v[0] * M, v[1] * M]);
    if (!sorted) { // one bar on the bench, split at finished cuts
      const e0 = [0, ...done.map(s => s.at), q.st.len];
      for (let i = 0; i < e0.length - 1; i++) { const sh = done.filter(s => s.at <= e0[i] + .1).reduce((a, s) => a + 60 * e((prog(s) - .62) / .3), 0), one = e0.length > 2 && this.pc.find(c => Math.abs(c.s.s0 - e0[i]) < 1 && Math.abs(c.s.s1 - e0[i + 1]) < 1);
        this.tube(T3(this.sub(e0[i], e0[i + 1]).map(v => [v[0] + this.x0 + sh, -v[1] - (1 - enter) * 1500])), one ? this.colour(one) : this.mat.stock); }
    } else this.pc.forEach((c, i) => {
      const before = this.pc.slice(0, i).length * 60, z = c.z * so; let pts;
      if (c.g) { const t = c.g.angs.map((a, j) => { const s = q.steps.find(s => s.k === 'bend' && s.g === c.g && s.j === j); return e((prog(s) - .25) / .55); }), bx = this.baseX(c); const x1 = bx.x, xs = this.X(c.s.s0) + before + sum(c.g.d.slice(0, bx.b)); pts = path(c.g.d, c.g.angs, t).map(v => [v[0] + xs + (x1 - xs) * so, -v[1] + z]); }
      else { const straight = !c.s.bent && !c.s.kept && !this.p.asIs, dx = straight ? (this.x0 + 150 - Math.min(...this.sub(c.s.s0, c.s.s1).map(v => v[0] + this.x0))) * so : 0; pts = this.sub(c.s.s0, c.s.s1).map(v => [v[0] + this.x0 + before * (1 - so) + dx, -v[1] + z]); }
      this.tube(T3(pts), this.colour(c));
      if ((step.k === 'done' || step.k === 'sort') && so > .9 && this.pc.findIndex(d => d.s.use === c.s.use && Math.abs(d.s.len - c.s.len) < 1 && label(this.p, d.s) === label(this.p, c.s)) === i) { const mid = pts[Math.floor(pts.length / 2)], a = pts[0], xm = pts.length === 2 ? (a[0] + mid[0]) / 2 : mid[0]; labs.push([xm * M, .1, mid[1] * M, (c.s.use ? label(this.p, c.s) : reusable(c.s) ? 'Reusable offcut' : 'Scrap') + ', ' + Math.round(c.s.len).toLocaleString('en') + ' mm']); }
    });
    // tools
    const cut = step.k === 'cut'; this.saw.visible = cut;
    if (cut) { const y = u < .3 ? .75 - e(u / .3) * .33 : u < .62 ? .42 - (u - .3) / .32 * (.2 + this.rad * 2) : .22 + e((u - .62) / .3) * .6; this.saw.position.set(this.X(step.at) * M + (cuts.indexOf(step)) * .06, y, 0); this.disc.rotation.x = this.T * 40; labs.push([this.X(step.at) * M, -.02, .32, step.h]); }
    this.ring.visible = cut && u < .5; if (this.ring.visible) { this.ring.position.set(this.X(step.at) * M + cuts.indexOf(step) * .06, 0, 0); this.ring.scale.setScalar(this.rad * 1.05); }
    const bend = step.k === 'bend'; this.man.visible = this.pin.visible = bend; this.rule.visible = !sorted;
    if (bend) {
      const c = this.pc.find(c => c.g === step.g), [ax, backw] = this.anchor(c, step.j), ang = step.g.angs[step.j], b = step.g.d[2 * step.j + 1], R = b / (Math.abs(ang) * RAD), side = Math.sign(ang), ri = Math.max(20, R - this.rad / M), t = e((u - .25) / .55), th = Math.abs(ang) * RAD * t, dir = backw ? -1 : 1;
      // In plan the bar turns toward -z for a positive angle
      this.man.scale.set(ri * M, 1, ri * M); this.man.position.set(ax * M, .02, (c.z - side * R) * M);
      const reach = b * (1 - t) + 160, px = ax + dir * (R * Math.sin(th) + reach * Math.cos(th)), pz = c.z - side * (R - R * Math.cos(th) + reach * Math.sin(th)), off = this.rad / M + 45; this.pin.position.set((px + dir * Math.sin(th) * off) * M, .03, (pz + side * Math.cos(th) * off) * M);
      labs.push([ax * M, .22, (c.z - side * R) * M, `${step.g.code}: ${Math.round(Math.abs(ang) * t)}° of ${Math.abs(ang)}°`]);
    }
    if (this.follow) { const a = this.shot(k - 1), b = this.shot(k), f = k ? e(u / .25) : 1, v = a.map((x, i) => x + (b[i] - x) * f), d = v[2]; this.orb.target.set(v[0], 0, v[1]); this.cam.position.set(v[0] + d * .07, d * .62, v[1] + d * .77); this.cam.lookAt(this.orb.target); }
    this.r.render(this.sc, this.cam); this.label(labs);
  }
  colour(c) { return c.s.use ? this.mat.use : reusable(c.s) ? this.mat.ret : this.mat.scr; }
  label(list) {
    while (this.labs.length < list.length) { const d = document.createElement('div'); d.className = 'lab'; this.el.append(d); this.labs.push(d); }
    const w = this.el.clientWidth, h = this.el.clientHeight, put = [];
    this.labs.forEach((d, i) => { const l = list[i]; d.hidden = !l; if (!l) return; d.textContent = l[3]; const v = new THREE.Vector3(l[0], l[1], l[2]).project(this.cam), dw = d.offsetWidth; const x = Math.max(4, Math.min(w - dw - 4, (v.x + 1) / 2 * w - dw / 2)); let y = (1 - v.y) / 2 * h - 26; while (put.some(p => Math.abs(p[1] - y) < 25 && x < p[0] + p[2] && p[0] < x + dw)) y += 25; d.hidden = v.z > 1 || y > h - 20 || y < -10; put.push([x, y, dw]); d.style.transform = `translate(${x}px,${y}px)`; });
  }
}
