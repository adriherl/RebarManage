// Pages, forms and charts.
const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const mm = v => Math.round(v).toLocaleString('en'), wt = k => k >= 1000 ? (k / 1000).toFixed(k >= 1e5 ? 1 : 2) + ' t' : (k >= 100 ? Math.round(k) : k.toFixed(1)) + ' kg', ton = k => (k / 1000).toFixed(1) + ' t';
const opt = (v, t, s) => `<option value="${esc(v)}"${s ? ' selected' : ''}>${esc(t)}</option>`;
let shown = 12, open = new Set(), cur = null, shop = null, selD = null, files = new Map();
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

function toast(t, ms = 5000) { $('toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').textContent = '', ms); }
function commit(fn, msg) { change(() => { fn(); if (S.auto) run(); else returnMarked(); }); render(); if (msg) toast(msg); }

/* ---------- material flow ---------- */
document.querySelectorAll('.th').forEach(t => t.innerHTML = '<span class="ln">Length, mm</span>' + [['Shape', 'c', 1], ['Dia', 'c', 2], ['a', '', 3], ['b', '', 4], ['c', '', 5], ['Total', '', 6], ['Pcs', '', 7], ['Weight', '', 8]].map(([x, c, i]) => `<span class="${c}" style="grid-column:${i};grid-row:2">${x}</span>`).join(''));

function row({shape, angs, dims, dia, len, qty, head, about, edit}) {
  const n = (v, l, c = '') => `<span class="n ${c}" data-l="${l}">${v}</span>`;
  const more = dims.length > 3 ? `<span class="x">${dims.slice(3).map((v, i) => LET[i + 3] + ' ' + mm(v)).join(', ')}</span>` : '';
  const c = i => dims[i] ? (about && i !== 1 ? '~' : '') + mm(dims[i]) : '';
  return `<div class="r">${edit ? `<button class="gb" data-shape="${edit}" aria-label="Change shape" data-tip="Change shape">${glyph(shape, dims)}</button>` : glyph(shape, dims, angs)}<span class="t">${head}</span>${n(dia, 'Dia')}${n(c(0), 'a')}${n(c(1), 'b')}${n(c(2), 'c')}${n(mm(len), 'Total', 'w')}${n(mm(qty), 'Pcs')}${n(wt(kg(dia, len, qty)), 'Weight', 'w')}${more}</div>`;
}
function wasteRow(p, w, st, live = true) {
  const re = marked(p, w), used = live && backOf(p, w) && usedBars(backOf(p, w).id);
  const head = `<span class="tag"><i class="${re ? 'u2' : 'u3'}"></i>${used ? 'Scrap, used again' : re ? 'Scrap, reusable' : w.bent ? 'Scrap, bent end' : 'Scrap'}</span>` + (live && !used ? `<button class="sm" data-mark="${esc(scrapKey(p, w))}">${re ? 'Not reusable' : 'Mark reusable'}</button>` : '');
  return row({shape: scrapShape(w), angs: w.angs, dims: cutDims(w), dia: st.dia, len: w.len, qty: p.bars, head});
}
// Surplus rows that match the filters, each with its patterns.
function flowList() {
  const q = $('q').value.trim().toLowerCase(), from = $('fFrom').value, to = $('fTo').value, dia = $('fDia').value, fw = $('fWaste').value, sort = $('fSort').value;
  const G = S.stock.filter(s => (!from || s.from === from) && (!dia || s.dia == dia)).map(s => {
    let ps = S.plan.filter(p => p.src === s.id && (!to || p.to.some(t => t[1] === to)) && (!fw || wastes(p).some(w => (fw === 'r') === marked(p, w))));
    if (q && !s.code.toLowerCase().includes(q)) { ps = ps.filter(p => p.to.some(t => t[0].toLowerCase().includes(q))); if (!ps.length) return null; }
    if ((to || fw) && !ps.length) return null;
    return {s, ps, w: sum(ps.map(p => kg(s.dia, s.len, p.bars))), i: kg(s.dia, s.len, left(s))};
  }).filter(Boolean);
  return G.sort((a, b) => sort === 'd' ? a.s.dia - b.s.dia || b.w - a.w : sort === 'i' ? b.i - a.i : b.w - a.w || b.i - a.i);
}
function flow() {
  const T = totals(), seg = [['u1', 'Utilized', T.use], ['u3', 'Scrap', T.scr], ['u4', 'Not used yet', T.idle]];
  $('balance').innerHTML = `<div class="stackb"${T.sur ? '' : ' hidden'}>${seg.map(s => `<i class="${s[0]}" style="flex:${Math.max(s[2], 1)} 1 0" data-tip="${s[1]}: ${ton(s[2])}"></i>`).join('')}</div><div class="keys"><div><b>${ton(T.sur)}</b>Surplus received</div>${seg.map(s => `<div><b>${ton(s[2])}</b><i class="k ${s[0]}"></i>${s[0] === 'u3' ? `<a href="#scrap">${s[1]}</a>` : s[1]}</div>`).join('')}</div>`;
  const keep = (id, list) => { const v = $(id).value; $(id).innerHTML = list.map(o => opt(o[0], o[1], String(o[0]) === v)).join(''); };
  keep('fFrom', [['', 'All sources'], ...[...new Set(S.stock.map(s => s.from))].map(x => [x, x])]);
  keep('fTo', [['', 'All shop drawings'], ...S.drawings.map(d => [d.title, (d.no ? d.no + ', ' : '') + d.title])]);
  keep('fDia', [['', 'All'], ...[...new Set(S.stock.map(s => s.dia))].sort((a, b) => a - b).map(d => [d, 'D' + d])]);
  const G = flowList(), to = $('fTo').value, fw = $('fWaste').value;
  $('groups').innerHTML = G.slice(0, shown).map(({s, ps}) => {
    const n = left(s), all = open.has(s.id) || ps.length <= 4, list = all ? ps : ps.slice(0, 3);
    const pats = list.map(p => `<div class="pat"><div class="box">${p.to.map((t, i) => { const g = p.asIs ? {d: s.dims, exact: true} : legs(t[4], t[3], s.dia, t[0]); return row({shape: t[4], dims: g.d, about: !g.exact, edit: `${p.id}:${i}`, dia: s.dia, len: t[3], qty: t[2], head: `<b>${esc(t[0])}</b>${esc(t[1])}${i ? '' : `<button class="sm" data-shop="${p.id}">${p.asIs ? 'View bar' : /bend/.test(p.op) ? 'Cut and bend' : 'Cut'}</button>`}`}); }).join('')}</div>${wastes(p).length ? `<div class="box ws">${wastes(p).map(w => wasteRow(p, w, s)).join('')}</div>` : '<div class="box ws none"><div class="r">No waste</div></div>'}</div>`).join('');
    const rest = !all ? `<div class="pat"><div class="box dash"><div class="r"><span>${ps.length - 3} more cutting patterns</span><button class="sm" data-open="${s.id}">Show all</button></div></div></div>` : '';
    const idle = n > 0 && !to && !fw ? `<div class="pat"><div class="box dash"><div class="r"><span>${mm(n)} ${n === 1 ? 'bar' : 'bars'} not used, ${wt(kg(s.dia, s.len, n))}</span><button class="sm" data-assign="${s.id}">Find a use</button></div></div></div>` : '';
    const head = `<b>${esc(s.code)}</b>${esc(s.from)}${s.cycle > 1 ? `, cycle ${s.cycle}` : ''}${s.mine && n === s.qty ? `<button class="sm" data-del="${s.id}">Delete</button>` : ''}`;
    return `<div class="grp"><div><div class="box st">${row({shape: s.shape, dims: s.dims, dia: s.dia, len: s.len, qty: s.qty, head, edit: s.parent ? '' : s.id})}<div class="meter" data-tip="${mm(s.qty - n)} of ${mm(s.qty)} bars used"><i style="width:${(1 - n / s.qty) * 100}%"></i></div></div></div><div class="pats">${pats + rest + idle}</div></div>`;
  }).join('') || `<p class="empty">${S.stock.length ? 'No bars match these filters.' : 'No surplus yet. Upload it in box 1.'}</p>`;
  $('more').hidden = G.length <= shown; $('more').textContent = `Show more (${G.length - Math.min(shown, G.length)} left)`;
  needsView(); $('undo').disabled = !past.length; $('xFlow').disabled = !G.length && !needList().length;
}
/* ---------- workshop ---------- */
function workshop() {
  const none = !S.plan.length; document.querySelectorAll('#v-workshop > :not(.head):not(#pSum)').forEach(x => x.hidden = none); $('pSel').disabled = $('prevP').disabled = $('nextP').disabled = none;
  if (none) { $('pSel').innerHTML = ''; $('pSum').textContent = 'Nothing is planned yet. Upload surplus and a future plan on the Material flow page.'; return; }
  if (!S.plan.some(p => p.id === cur)) cur = (S.plan.find(p => p.id === 'P059') || S.plan[0]).id;
  const p = S.plan.find(p => p.id === cur), st = stock(p.src), q = sequence(p), L = st.len;
  $('pSel').innerHTML = S.plan.map(x => opt(x.id, `${x.id}: ${stock(x.src).code} to ${[...new Set(x.to.map(t => t[0]))].join(', ')}`, x.id === cur)).join('');
  $('pSum').textContent = `${p.op}. ${mm(p.bars)} ${p.bars === 1 ? 'bar' : 'bars'} of ${st.code} (D${st.dia}, ${mm(L)} mm) for ${[...new Set(p.to.map(t => t[1]))].join(' and ')}.`;
  $('steps').innerHTML = q.steps.map((s, i) => `<li><button data-step="${i}"><b>${esc(s.h)}</b><span>${esc(s.x)}</span></button></li>`).join('');
  $('cutBox').innerHTML = `<div class="cut">${q.sg.map(s => `<div class="${s.use ? 'u1' : marked(p, s) ? 'w-r' : 'w-s'}" style="flex:${s.len} 1 0" data-tip="${esc(s.use ? label(p, s) : marked(p, s) ? 'Reusable scrap' : s.bent ? 'Bent end, scrap' : 'Scrap')}: ${mm(s.len)} mm, ${kg(st.dia, s.len).toFixed(1)} kg">${s.len / L > .09 ? mm(s.len) : ''}</div>`).join('')}</div>
  <div class="scroll"><table><tr><th>Piece</th><th class="l">Result</th><th>From, mm</th><th>Cut at, mm</th><th>Length, mm</th><th>kg each</th><th>Total pcs</th><th>Total weight</th></tr>${q.sg.map((s, i) => `<tr><td>${i + 1}</td><td class="l">${s.use ? `<b>${esc(label(p, s))}</b>` : `<span class="tag"><i class="${marked(p, s) ? 'u2' : 'u3'}"></i>${marked(p, s) ? 'Reusable scrap' : s.bent ? 'Bent end, scrap' : 'Scrap'}</span>`}</td><td>${mm(s.s0)}</td><td>${i < q.sg.length - 1 ? mm(s.s1) : 'end'}</td><td>${mm(s.len)}</td><td>${kg(st.dia, s.len).toFixed(2)}</td><td>${mm(p.bars)}</td><td>${wt(kg(st.dia, s.len, p.bars))}</td></tr>`).join('')}</table></div>
  <div class="tools"><label>Bars completed, of ${p.bars}<input id="done" type="number" min="0" max="${p.bars}" value="${p.done || 0}"></label><label>&nbsp;<button id="rm">Remove from plan</button></label></div>`;
  $('bendH').hidden = $('bendBox').hidden = !q.groups.length;
  $('bendBox').innerHTML = q.groups.map((g, gi) => bendCard(g, gi, st)).join('');
  const R = ['Cut square with a saw or shear. Do not flame-cut.', 'Do not straighten or re-bend a bar that is already bent. Cut the bent end off, or use the bar as it is.', `Use it only where D${st.dia} is specified.`];
  if (st.thread && q.sg.length > 1) R.push('The bar is threaded. A cut removes the thread at that end, so thread the new end if the bar needs a coupler.');
  p.to.forEach(t => { if (!ANG[t[4]]) R.push(`Shape ${esc(t[4])} is not defined yet, so the bends of ${esc(t[0])} are not shown. Define it on the Specification page.`); });
  $('rules').innerHTML = R.map(r => `<li>${r}</li>`).join('');
  if (!window.THREE) { $('glMsg').textContent = 'The 3D view could not load. The cutting layout and bending schedule below still apply.'; return; }
  try {
    if (!shop) { shop = new Shop($('gl')); $('glMsg').hidden = true; shop.onTick = tick; shop.onFollow = v => $('follow').setAttribute('aria-pressed', v); }
    if (workshop.sig !== JSON.stringify([p, S.legs, S.good])) { workshop.sig = JSON.stringify([p, S.legs, S.good]); shop.load(p); shop.setFollow(true); shop.playing = !calm; }
    $('seek').max = shop.N; shop.size(); tick();
  } catch (e) { console.error(e); $('glMsg').hidden = false; $('glMsg').textContent = 'This browser cannot show the 3D view. The cutting layout and bending schedule below still apply.'; }
}
function sketch(dims, angs, name) {
  const g = {d: dims, angs};
  const pts = path(squash(g.d, 9).map((v, i) => i % 2 ? v : v * 3), g.angs), many = angs.length > 6, f = fit(pts, 340, 210, many ? 26 : 62, angs.length === 1), P = [[0, 0]];
  // label anchors: middle of each straight in the same compressed drawing
  const sq = squash(g.d, 9).map((v, i) => i % 2 ? v : v * 3); let acc = 0; const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const at = s => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const k = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; };
  let s = 0; const c = f([(Math.min(...pts.map(p => p[0])) + Math.max(...pts.map(p => p[0]))) / 2, (Math.min(...pts.map(p => p[1])) + Math.max(...pts.map(p => p[1]))) / 2]);
  const txt = sq.map((v, i) => { const m = s + v / 2; s += v; if (i % 2 || (g.angs.length === 5 && Math.abs(g.angs[0]) === 135 && (i === 0 || i === 10))) return ''; const q = f(at(m)), a = f(at(Math.max(0, m - 2))), b = f(at(m + 2)), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; let nx = -dy / l, ny = dx / l; if ((q[0] - c[0]) * nx + (q[1] - c[1]) * ny < -.01) { nx = -nx; ny = -ny; } return `<text x="${(q[0] + nx * (many ? 12 : 28)).toFixed(1)}" y="${(q[1] + ny * (many ? 12 : 17) + 5).toFixed(1)}">${LET[i]}${many ? '' : ' ' + mm(g.d[i])}</text>`; }).join('');
  return `<svg class="sk" viewBox="0 0 340 210" role="img" aria-label="Shape of ${esc(name)}"><path d="${pathD(pts, f)}"/>${txt}</svg>`;
}
function bendCard(g, gi, st) {
  const rows = g.angs.map((a, j) => { if (j === g.pre) return `<tr><td>${j + 1}</td><td colspan="5" class="l">${Math.abs(a)}°, already on the surplus bar. Do not bend it.</td></tr>`; const m = sum(g.d.slice(0, 2 * j + 1)); return `<tr><td>${j + 1}</td><td>${mm(m)}</td><td>${Math.abs(a)}°</td><td>${a > 0 ? 'Left' : 'Right'}</td><td>${mm(2 * g.d[2 * j + 1] / (Math.abs(a) * RAD) - st.dia)}</td><td>${LET[2 * j + 1]} ${mm(g.d[2 * j + 1])}</td></tr>`; }).join('');
  return `<div class="bend">${sketch(g.d, g.angs, g.code)}<div><h3>${esc(g.code)}, shape ${esc(g.shape)}${nameOf(g.shape) ? ', ' + esc(nameOf(g.shape).replace(/ \(.*\)$/, '').toLowerCase()) : ''}</h3>
  <p class="${g.exact ? 'ok' : 'warn'}" style="margin:0 0 8px">${g.exact ? 'Leg lengths set.' : 'Leg lengths are estimated from the total length. Set them from the shop drawing before bending.'}</p>
  <div class="scroll"><table><tr><th>Bend</th><th>Mark from end, mm</th><th>Turn</th><th>Direction</th><th>Mandrel, mm</th><th>Arc length</th></tr>${rows}</table></div>
  <p><button data-barshape="${gi}">Change shape or legs</button></p></div></div>`;
}
function tick() {
  const i = Math.min(shop.N - 1, Math.floor(shop.T)); $('seek').value = shop.T; $('play').textContent = shop.playing ? 'Pause' : shop.T >= shop.N ? 'Replay' : 'Play';
  if (tick.i !== i || !document.querySelector('#steps [aria-current]')) { tick.i = i; document.querySelectorAll('#steps button').forEach((b, k) => { if (k === i) { b.setAttribute('aria-current', 'step'); const o = $('steps'); if (b.offsetTop - o.offsetTop < o.scrollTop || b.offsetTop - o.offsetTop + b.offsetHeight > o.scrollTop + o.clientHeight) o.scrollTop = b.offsetTop - o.offsetTop - 60; } else b.removeAttribute('aria-current'); }); }
}
const go = T => { shop.playing = false; shop.T = Math.max(0, Math.min(shop.N, T)); shop.dirty = true; tick(); };
$('play').onclick = () => { if (!shop) return; if (shop.T >= shop.N) shop.T = 0; shop.playing = !shop.playing; tick(); };
$('back').onclick = () => shop && go(Math.ceil(shop.T) - 1); $('fwd').onclick = () => shop && go(Math.floor(shop.T) + 1);
$('seek').oninput = e => shop && go(+e.target.value); $('speed').onchange = e => shop && (shop.speed = +e.target.value);
$('follow').onclick = () => shop && shop.setFollow(!shop.follow);
$('pSel').onchange = e => { cur = e.target.value; workshop(); };
const hop = d => { const i = S.plan.findIndex(p => p.id === cur); cur = S.plan[(i + d + S.plan.length) % S.plan.length].id; workshop(); };
$('prevP').onclick = () => hop(-1); $('nextP').onclick = () => hop(1);

/* ---------- drawings ---------- */
async function putFile(id, f) { await cloud.upload(id, f); files.set(id, f); }
async function getFile(id) { if (!files.has(id)) { const f = await cloud.download(id); if (!f) return; files.set(id, f); } return files.get(id); }
const lib = (u, k) => window[k] ? Promise.resolve() : new Promise((r, j) => { const s = document.createElement('script'); s.src = u; s.onload = r; s.onerror = () => j(Error('Could not load the file reader')); document.head.append(s); });
function drawings() {
  if (!S.drawings.some(d => d.id === selD)) selD = S.drawings[0]?.id;
  $('drwT').innerHTML = '<tr><th>Shop drawing</th><th class="l">Number</th><th>Bars covered</th><th>From surplus</th><th>File</th></tr>' + S.drawings.map(d => { let n = 0, w = 0; S.plan.forEach(p => p.to.forEach(t => { if (t[1] === d.title) { n += t[2]; w += kg(stock(p.src).dia, t[3], t[2]); } })); return `<tr aria-selected="${d.id === selD}"><td><button class="ttl" data-drw="${d.id}">${esc(d.title)}</button></td><td class="l">${esc(d.no) || '<span class="ok">Not set</span>'}</td><td>${mm(n)}</td><td>${wt(w)}</td><td><button class="sm" data-att="${d.id}">${d.file ? 'Replace' : 'Attach'}</button></td></tr>`; }).join('');
  const d = S.drawings.find(d => d.id === selD); $('drwView').hidden = !d; if (!d) return;
  const by = {}; S.plan.forEach(p => p.to.forEach(t => { if (t[1] === d.title) { const k = t[0]; by[k] ??= {n: 0, len: t[3], dia: stock(p.src).dia, sh: t[4]}; by[k].n += t[2]; } }));
  $('drwView').innerHTML = `<h2>${esc(d.title)}</h2><div class="f"><label class="wide">Drawing number and revision<input id="drwNo" value="${esc(d.no)}" placeholder="e.g. SD-052 R1"></label></div><div class="pg" id="pg">${d.file ? 'Opening ' + esc(d.file) : 'No file attached yet.'}</div><p style="margin:0 0 12px"><button data-att="${d.id}">${d.file ? 'Replace file' : 'Attach PDF or image'}</button></p>
  <div class="scroll"><table><tr><th>Bar</th><th>Dia</th><th>Length, mm</th><th>Pcs from surplus</th></tr>${Object.entries(by).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.dia}</td><td>${mm(v.len)}</td><td>${mm(v.n)}</td></tr>`).join('') || '<tr><td colspan="4">No bars yet.</td></tr>'}</table></div>`;
  $('drwNo').onchange = e => commit(() => d.no = e.target.value.trim()); if (d.file) preview(d);
}
async function preview(d) {
  const f = await getFile(d.id), pg = $('pg'); if (!pg || selD !== d.id) return;
  if (!f) { pg.textContent = `${d.file} could not be opened. Check your connection, or attach it again.`; return; }
  try {
    if (f.type.startsWith('image/')) { const i = new Image(); i.alt = d.file; i.src = URL.createObjectURL(f); pg.replaceChildren(i); return; }
    const B = 'vendor/'; await lib(B + 'pdf.min.js', 'pdfjsLib'); await lib(B + 'pdf.worker.min.js', 'pdfjsWorker'); pdfjsLib.GlobalWorkerOptions.workerSrc = B + 'pdf.worker.min.js';
    const doc = await pdfjsLib.getDocument({data: await f.arrayBuffer(), isEvalSupported: false}).promise; let n = 1;
    const show = async () => { const page = await doc.getPage(n), v = page.getViewport({scale: 1}), k = 1500 / v.width, vp = page.getViewport({scale: k}), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await page.render({canvasContext: c.getContext('2d'), viewport: vp}).promise; if (selD !== d.id || !pg.isConnected) return; const nav = document.createElement('p'); nav.innerHTML = `<button class="sm">Previous page</button> Page ${n} of ${doc.numPages} <button class="sm">Next page</button>`; nav.children[0].onclick = () => { if (n > 1) { n--; show(); } }; nav.children[1].onclick = () => { if (n < doc.numPages) { n++; show(); } }; pg.replaceChildren(...(doc.numPages > 1 ? [nav, c] : [c])); };
    await show();
  } catch (e) { console.error(e); pg.textContent = `${d.file} is attached, but it could not be shown here.`; }
}
$('file').onchange = async e => { const f = e.target.files[0], id = $('file').dataset.id; e.target.value = ''; if (!f) return; selD = id; await intake([f], {el: S.drawings.find(d => d.id === id).title}); };
$('addDrw').onclick = () => { ask(`<h2>Add shop drawing</h2><div class="f"><label class="wide">Title<input id="dT" required placeholder="e.g. Inner wall W2-3"></label><label class="wide">Number and revision<input id="dN"></label></div><div class="acts"><button value="no" formnovalidate>Cancel</button><button value="yes" class="pri">Add drawing</button></div>`, () => { const t = $('dT').value.trim(); if (!t) return false; if (S.drawings.some(d => d.title === t)) { toast('A drawing with that title already exists.'); return false; } const id = 'D' + Date.now(); commit(() => S.drawings.push({id, title: t, no: $('dN').value.trim(), file: ''})); selD = id; drawings(); }); };

/* ---------- scrap ---------- */
let scrapL = []; // the rows shown now
const straight = o => usable({dims: o.dims}).len;
function scrap() {
  const all = scraps(), f = $('rShow').value, dia = $('rDia').value, shp = $('rShp').value, min = +$('rMin').value || 0, sort = $('rSort').value, w = (o, n) => kg(o.dia, o.len, n), pcs = (L, k) => [(n => `${mm(n)} ${n === 1 ? 'piece' : 'pieces'}`)(sum(L.map(o => k(o)))), wt(sum(L.map(o => w(o, k(o)))))];
  $('rDia').innerHTML = opt('', 'All') + [...new Set(all.map(o => o.dia))].sort((a, b) => a - b).map(d => opt(d, 'D' + d, String(d) === dia)).join('');
  const L = scrapL = all.filter(o => (f === 'yes' ? o.good : f === 'no' ? !o.good : f === 'used' ? o.free < o.qty : true) && (!dia || o.dia == dia) && (!shp || (shp === 's') === (o.dims.length === 1)) && straight(o) >= min)
    .sort((a, b) => sort === 'w' ? w(b, b.free) - w(a, a.free) : sort === 'd' ? a.dia - b.dia || b.len - a.len : straight(b) - straight(a));
  const T = pcs(all, o => o.free), G = pcs(all.filter(o => o.good), o => o.free), U = pcs(all, o => o.qty - o.free);
  $('rSum').innerHTML = [[T[1], `scrap in total, ${T[0]}`], [G[1], `of it marked reusable, ${G[0]}`], [U[1], `used again already, ${U[0]}`]].map(([b, t]) => `<div><b>${b}</b>${t}</div>`).join(''); $('rSum').hidden = !all.length;
  $('rT').innerHTML = '<tr><th class="l">Reusable</th><th class="l">Scrap from</th><th class="l">Shape</th><th>Dia</th><th>Length, mm</th><th>Pieces</th><th>Weight</th><th class="l">Used again for</th><th class="l">Next step</th></tr>' + L.map((o, i) => {
    const uses = o.used.flatMap(p => p.to.map(t => `<span class="use">${glyph(t[4], legs(t[4], t[3], o.dia, t[0]).d)}<span>${mm(t[2])} pcs ${esc(t[0])}, ${esc(t[1])}</span></span>`)), bent = o.dims.length > 1, name = bent ? (nameOf(o.shape) || 'Bent').replace(/ \(.*\)$/, '') : 'Straight', free = o.back.filter(b => left(b) > 0);
    return `<tr><td class="l"><label class="mk"><input type="checkbox" data-i="${i}"${o.good ? ' checked' : ''} aria-label="${esc(`${o.src.code}, ${mm(o.len)} mm, reusable`)}"></label></td><td class="l"><b>${esc(o.src.code)}</b><br><span class="ok">${esc(o.src.from)}, ${mm(o.src.len)} mm bar</span></td><td class="l"><span class="use">${glyph(o.shape, o.dims, o.w.angs)}<span>${esc(name)}</span></span></td><td>${o.dia}</td><td><b>${mm(o.len)}</b>${bent ? `<br><span class="ok">${mm(straight(o))} straight</span>` : ''}</td><td>${o.free < o.qty ? `${mm(o.free)} of ${mm(o.qty)}` : mm(o.qty)}</td><td>${wt(w(o, o.free))}</td><td class="l">${uses.join('') || '<span class="ok">Not used</span>'}</td><td class="l"><span class="acts">${free.length ? `<button class="sm" data-assign="${free.map(b => b.id)}">Find a use</button>` : ''}<button class="sm" data-shop="${o.p.id}">See how it is cut</button></span></td></tr>`; }).join('');
  $('rT').hidden = !L.length; $('rNone').hidden = !!L.length; $('rNone').textContent = all.length ? 'No scrap matches these filters.' : 'No scrap yet. It appears here once surplus is matched to a plan.';
  $('rAll').disabled = !L.some(o => !o.good); $('rNo').disabled = !L.some(o => o.good && o.free === o.qty); $('undo3').disabled = !past.length; $('xScrap').disabled = !L.length;
}
['rShow', 'rDia', 'rShp', 'rMin', 'rSort'].forEach(i => $(i).oninput = scrap);
// Marked scrap goes into surplus and is matched to the open plan at once. Scrap that a pattern uses stays marked.
function setMarks(L, on) {
  const busy = on ? [] : L.filter(o => o.free < o.qty), go = L.filter(o => o.good !== on && !busy.includes(o)), n = sum(go.map(o => o.qty)), open = () => sum(S.needs.filter(x => !x.hold).map(openQty)), was = open();
  if (go.length) commit(() => { markScrap(go.map(o => o.key), on); }); else render(); const got = was - open();
  toast(busy.length ? `${busy.map(o => o.src.code).join(', ')}: the plan already uses this scrap. Remove that pattern first.` : on ? `${mm(n)} pieces marked reusable and added to surplus.${got > 0 ? ` ${mm(got)} pieces of the plan are now made from them.` : ''}` : `${mm(n)} pieces are scrap again.`);
}
$('rT').addEventListener('change', e => { const o = scrapL[e.target.dataset.i]; if (o) setMarks([o], e.target.checked); });
$('rAll').onclick = () => setMarks(scrapL, true); $('rNo').onclick = () => setMarks(scrapL.filter(o => o.free === o.qty), false); $('undo3').onclick = () => $('undo').onclick();

/* ---------- not used yet ---------- */
function unusedList(all = idleBars()) {
  const dia = $('nDia').value, src = $('nSrc').value, min = +$('nMin').value || 0, sort = $('nSort').value;
  return all.filter(x => (!dia || x.s.dia == dia) && (!src || x.s.from === src) && x.len >= min).sort((a, b) => sort === 'l' ? b.len - a.len : sort === 'd' ? a.s.dia - b.s.dia || b.len - a.len : b.w - a.w);
}
function unused() {
  const all = idleBars(), dia = $('nDia').value, src = $('nSrc').value, off = scraps().filter(o => o.good && o.free);
  $('nDia').innerHTML = opt('', 'All') + [...new Set(all.map(x => x.s.dia))].sort((a, b) => a - b).map(d => opt(d, 'D' + d, String(d) === dia)).join('');
  $('nSrc').innerHTML = opt('', 'All sources') + [...new Set(all.map(x => x.s.from))].map(f => opt(f, f, f === src)).join('');
  const L = unusedList(all); $('xNone').disabled = !L.length;
  $('nSum').innerHTML = `<div><b>${mm(sum(all.map(x => x.n)))}</b>surplus bars not used, ${wt(sum(all.map(x => x.w)))}</div><div><b>${mm(sum(off.map(o => o.free)))}</b>pieces of scrap marked reusable, ${wt(sum(off.map(o => kg(o.dia, o.len, o.free))))}<br><a href="#scrap">See Scrap</a></div>`; $('nSum').hidden = !S.stock.length;
  $('nT').innerHTML = '<tr><th>Bar</th><th class="l">Shape</th><th>Dia</th><th>Length, mm</th><th>Not used pcs</th><th>Weight</th><th class="l">Why it has no use yet</th><th class="l">Next step</th></tr>' + L.map(({s, n, w, len, why}) => `<tr><td><b>${esc(s.code)}</b><br><span class="ok">${esc(s.from)}</span></td><td class="l">${glyph(s.shape, s.dims)}</td><td>${s.dia}</td><td><b>${mm(s.len)}</b>${s.dims.length > 1 ? `<br><span class="ok">${mm(len)} straight</span>` : ''}</td><td>${mm(n)} of ${mm(s.qty)}</td><td>${wt(w)}</td><td class="l">${esc(why)}</td><td class="l"><button class="sm" data-assign="${s.id}">Find a use</button></td></tr>`).join('');
  $('nT').hidden = !L.length; $('nNone').hidden = !!L.length; $('nNone').textContent = all.length ? 'No bars match these filters.' : S.stock.length ? 'All surplus bars have a use.' : 'No surplus yet. Upload it on the Material flow page.';
}
['nDia', 'nSrc', 'nMin', 'nSort'].forEach(i => $(i).oninput = unused);

/* ---------- statistics ---------- */
function stats() {
  if (!S.stock.length) { $('stTitle').textContent = 'No surplus uploaded yet'; ['kpis', 'lg', 'cDia', 'cEl', 'cBand', 'cOp', 'cyc', 'idle'].forEach(i => $(i).innerHTML = ''); return; }
  const T = totals(), C = [['use', 'u1', 'Utilized'], ['scr', 'u3', 'Scrap'], ['idle', 'u4', 'Not used yet']];
  $('stTitle').textContent = `${Math.round(T.use / T.sur * 100)}% of the surplus is used; ${ton(T.idle)} still needs a use`;
  const rp = v => 'Rp ' + (Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(2) + ' billion' : Math.round(v / 1e6).toLocaleString('en') + ' million');
  $('kpis').innerHTML = [[ton(T.use), `utilized, from ${ton(T.sur)} received`], [(T.scr / (T.sur - T.idle || 1) * 100).toFixed(1) + '%', `scrap rate on bars cut or used, ${ton(T.scr)}`], [ton(T.mark), 'of the scrap is marked reusable'], [rp(T.use * S.price), 'steel that need not be bought'], [rp((T.scr - T.mark) * (S.price - S.scrapP)), 'lost when the other scrap is sold'], [Math.round(T.done / (T.use || 1) * 100) + '%', `of the plan completed on site, ${ton(T.done)}`]].map(k => `<div><b>${k[0]}</b>${k[1]}</div>`).join('');
  $('lg').innerHTML = C.map(c => `<span><i class="k ${c[1]}"></i>${c[2]}</span>`).join('');
  const D = Object.entries(T.dia), mx = Math.max(...D.map(([, v]) => C.reduce((a, c) => a + v[c[0]], 0)));
  $('cDia').innerHTML = D.map(([d, v]) => { const t = C.reduce((a, c) => a + v[c[0]], 0); return `<div class="br"><span>D${d}</span><span class="b">${C.filter(c => v[c[0]] > 0).map(c => `<i class="${c[1]}" style="width:${v[c[0]] / mx * 100}%" data-tip="D${d}, ${c[2].toLowerCase()}: ${wt(v[c[0]])}"></i>`).join('')}</span><span>${ton(t)}</span></div>`; }).join('');
  const bars = (L, u = 'u1', f = ton) => { const m = Math.max(...L.map(x => x[1]), 1); return L.map(x => `<div class="br"><span>${esc(x[0])}</span><span class="b"><i class="${x[2] || u}" style="width:${x[1] / m * 100}%" data-tip="${esc(x[0])}: ${x[3] || f(x[1])}"></i></span><span>${f(x[1])}</span></div>`).join(''); };
  $('cEl').innerHTML = bars(Object.entries(T.el).sort((a, b) => b[1] - a[1]));
  $('cOp').innerHTML = bars(Object.entries(T.op).sort((a, b) => b[1] - a[1]));
  const B = [[0, 500], [500, 1000], [1000, 2000], [2000, 4000], [4000, 1e9]].map(([a, b]) => { const v = {n: 0, ret: 0, scr: 0}; S.plan.forEach(p => wastes(p).forEach(w => { if (w.len >= a && w.len < b) { v.n += p.bars; v[marked(p, w) ? 'ret' : 'scr'] += kg(stock(p.src).dia, w.len, p.bars); } })); return [b > 1e8 ? 'Over 4,000 mm' : a ? `${mm(a)} to ${mm(b)} mm` : 'Under 500 mm', v]; }), bm = Math.max(...B.map(([, v]) => v.ret + v.scr), 1);
  $('cBand').innerHTML = `<div class="legend"><span><i class="k u2"></i>Marked reusable</span><span><i class="k u3"></i>Not marked</span></div>` + B.map(([l, v]) => `<div class="br"><span>${l}</span><span class="b">${[['ret', 'u2', 'marked reusable'], ['scr', 'u3', 'not marked']].filter(c => v[c[0]]).map(c => `<i class="${c[1]}" style="width:${v[c[0]] / bm * 100}%" data-tip="${l}: ${wt(v[c[0]])} ${c[2]}, ${mm(v.n)} pieces in this band"></i>`).join('')}</span><span>${v.n ? wt(v.ret + v.scr) : 'none'}</span></div>`).join('');
  $('cyc').innerHTML = '<tr><th>Cycle</th><th>Surplus in</th><th>Utilized</th><th>Reusable scrap</th><th>Other scrap</th><th>Not used</th></tr>' + Object.entries(T.cyc).map(([c, v]) => `<tr><td>${c === '1' ? '1, original surplus' : c + ', reusable scrap'}</td>${['sur', 'use', 'ret', 'scr', 'idle'].map(k => `<td>${wt(v[k])}</td>`).join('')}</tr>`).join('');
  $('idle').innerHTML = '<tr><th>Bar</th><th>Dia</th><th>Length, mm</th><th>Bars</th><th>Weight</th><th></th></tr>' + S.stock.filter(s => !s.parent).map(s => [s, left(s), kg(s.dia, s.len, left(s))]).filter(x => x[1] > 0).sort((a, b) => b[2] - a[2]).slice(0, 8).map(([s, n, w]) => `<tr><td>${esc(s.code)}</td><td>${s.dia}</td><td>${mm(s.len)}</td><td>${mm(n)}</td><td>${wt(w)}</td><td><button class="sm" data-assign="${s.id}">Find a use</button></td></tr>`).join('');
  for (const [i, k] of [['price', 'price'], ['scrapP', 'scrapP']]) { $(i).value = S[k]; $(i).onchange = e => { const v = +e.target.value; if (v > 0) commit(() => { S[k] = v; }); }; }
}

/* ---------- entry forms ---------- */
let onYes = null;
function ask(html, yes) { ed = null; $('dlgF').oninput = null; $('dlgF').innerHTML = html; onYes = yes; if (!$('dlg').open) $('dlg').showModal(); }
$('dlgF').onsubmit = e => { if (e.submitter?.value === 'yes' && onYes?.() === false) e.preventDefault(); };
const DIAS = Object.keys(DATA.uw);
const barFields = (dia, v = {}) => `<label>Bar code<input id="eCode" required value="${esc(v.code || '')}" placeholder="e.g. W3-20a"></label><label>Diameter<select id="eDia">${DIAS.map(d => opt(d, 'D' + d, d == dia)).join('')}</select></label><label>Quantity<input id="eQty" type="number" min="1" value="${v.qty || 10}"></label>`;
// Shape editor: choose a known shape or change its bends to make a new one. o: {dia, shape, dims, keep, fix}
let ed = null;
function shapeEd(o, cb) {
  const a = (ANG[o.shape] || []).slice(), d = o.dims?.length === 2 * a.length + 1 ? o.dims : null;
  ed = {dia: o.dia, shape: o.shape, a, legs: Array.from({length: a.length + 1}, (_, i) => d ? Math.round(d[2 * i]) : ''), arcs: a.map((x, i) => d ? d[2 * i + 1] : arc(o.dia, x)), corner: false, name: o.fix || '', keep: o.keep, fix: o.fix, cb};
  drawEd();
}
function edGet() {
  const {a, dia} = ed, L = ed.legs.map(Number), dims = ed.corner ? fromCorners(L, a, dia) : L.flatMap((v, i) => i < a.length ? [v, ed.arcs[i]] : [v]), len = Math.round(sum(dims)); if (dims.length > 1 && Math.abs(sum(dims) - len) > 1e-9) dims[dims.length - 1] += len - sum(dims);
  const known = ed.fix ? null : a.length ? (ANG[ed.shape] && twin(a) && ANG[ed.shape].join() === a.join() ? ed.shape : twin(a)) : 'E', shape = known || (ed.name || freeName()).trim().toUpperCase();
  let err = ''; if (ed.legs.some(v => !(+v > 0))) err = 'Enter every leg length.'; else if (dims.some(v => v < 0)) err = 'A leg is too short for its bends.'; else if (a.some(x => !(Math.abs(x) > 0 && Math.abs(x) <= 180))) err = 'A bend must be between 1 and 180 degrees.'; else if (!known && !ed.fix && ANG[shape]) err = `Shape ${shape} already exists. Give the new shape another name.`; else if (!known && !/^[\w-]{1,8}$/.test(shape)) err = 'Name the new shape with up to 8 letters or digits.';
  return {shape, angs: a, dims, len, isNew: !known, err};
}
const keepShape = v => { if (v.isNew) { S.removed = S.removed.filter(k => k !== v.shape); S.sample[v.shape] = v.dims.slice(); S.shapes[v.shape] = v.angs.slice(); syncShapes(); } };
function drawEd() {
  const e = ed, n = e.a.length;
  $('ed').innerHTML = `${e.fix && ANG[e.fix] ? '' : `<div class="gal" role="group" aria-label="Known shapes">${Object.keys(ANG).map(k => `<button type="button" data-pickshape="${esc(k)}">${glyph(k)}<span>${esc(k)}</span></button>`).join('')}</div>`}
  <div class="edg"><div id="edSk"></div><div><div class="legs">${e.legs.map((v, i) => `<label>Leg ${e.corner ? LET[i] : LET[2 * i]}, mm<input id="edL${i}" type="number" min="1" data-el="${i}" value="${v}"></label>${i < n ? `<label>Bend ${i + 1}, °<input id="edA${i}" type="number" min="1" max="180" data-ea="${i}" value="${Math.abs(e.a[i])}"></label><label>Turn<select id="edT${i}" data-et="${i}"><option value="1">Left</option><option value="-1"${e.a[i] < 0 ? ' selected' : ''}>Right</option></select></label><button type="button" class="sm rb" data-rb="${i}" aria-label="Remove bend ${i + 1}">Remove</button>` : ''}<i class="brk"></i>`).join('')}</div>
  <p style="margin:10px 0 0;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="sm" id="edAdd">Add a bend</button>${e.keep ? `<button type="button" class="sm" id="edFit">Fit longest leg to ${mm(e.keep)} mm</button>` : ''}</p></div></div>
  ${n ? `<label class="inl" style="margin-top:10px">Leg lengths are <select id="edM"><option value="">straight parts, as on the shop drawing (a, c, e)</option><option value="1"${e.corner ? ' selected' : ''}>corner to corner (a, b, c)</option></select></label>` : ''}
  <div id="edN" class="f" style="margin:10px 0 0"></div><p id="edMsg" role="status" style="margin:8px 0 0"></p>`;
  live();
}
function live() {
  const e = ed, v = edGet(), ok = !v.err || !e.legs.some(x => !(+x > 0)), show = e.legs.every(x => +x > 0) && v.dims.every(x => x >= 0) ? v.dims : legsFor(e.a, e.dia);
  document.querySelectorAll('[data-pickshape]').forEach(b => b.setAttribute('aria-pressed', !v.isNew && b.dataset.pickshape === v.shape));
  $('edSk').innerHTML = sketch(show, e.a, v.shape); if (!e.legs.every(x => +x > 0)) $('edSk').querySelectorAll('text').forEach((t, i) => t.textContent = t.textContent.split(' ')[0]);
  const need = v.isNew && !e.fix; if (need !== !!$('edName')) $('edN').innerHTML = need ? `<label>Name of this new shape<input id="edName" maxlength="8" value="${esc(e.name || freeName())}"></label>` : '';
  const df = e.keep ? v.len - e.keep : 0; $('edMsg').className = v.err ? 'warn' : 'ok';
  $('edMsg').textContent = v.err || `Total ${mm(v.len)} mm, ${kg(e.dia, v.len).toFixed(1)} kg.` + (v.dims.length > 1 ? ` Bends use ${v.dims.filter((x, i) => i % 2).map(x => mm(x)).join(' + ')} mm.` : '') + (e.keep ? Math.abs(df) < 1 ? ' Same total as before.' : ` That is ${mm(Math.abs(df))} mm ${df > 0 ? 'longer' : 'shorter'} than before, so it will be matched again.` : '');
  e.cb?.(v);
}
function legsFor(a, dia) { const out = []; for (let i = 0; i <= a.length; i++) { out.push(i === Math.floor(a.length / 2) ? 1500 : 700); if (i < a.length) out.push(arc(dia, a[i])); } return out; }
function edSet(a) { const n = a.length + 1; ed.a = a; ed.arcs = a.map(x => arc(ed.dia, x)); ed.legs = Array.from({length: n}, (_, i) => ed.legs[i] ?? (ed.fix ? 500 : '')); drawEd(); }
$('dlgF').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); }); // Enter would press Cancel
$('dlgF').addEventListener('input', e => {
  const t = e.target, d = t.dataset; if (!ed || !$('ed')) return;
  if (d.el) ed.legs[d.el] = t.value; else if (d.ea) { ed.a[d.ea] = (Math.sign(ed.a[d.ea]) || 1) * (+t.value || 0); ed.arcs[d.ea] = arc(ed.dia, ed.a[d.ea]); } else if (d.et) ed.a[d.et] = Math.abs(ed.a[d.et]) * +t.value; else if (t.id === 'edM') { ed.corner = !!t.value; return drawEd(); } else if (t.id === 'edName') ed.name = t.value; else if (t.id === 'eDia') { ed.dia = +t.value; ed.arcs = ed.a.map(x => arc(ed.dia, x)); }
  live();
});
$('dlgF').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !ed || !$('ed')) return;
  if (b.dataset.pickshape) { const k = b.dataset.pickshape; ed.shape = k; const a = ANG[k].slice(); if (ed.keep) { const g = legs(k, ed.keep, ed.dia).d; ed.legs = g.filter((v, i) => i % 2 === 0).map(v => Math.max(0, Math.round(v))); ed.corner = false; } edSet(a); }
  else if (b.id === 'edAdd') edSet([...ed.a, 90]); else if (b.dataset.rb) { const i = +b.dataset.rb; ed.legs.splice(i + 1, 1); edSet(ed.a.filter((x, k) => k !== i)); }
  else if (b.id === 'edFit') { const v = edGet(); let i = 0; ed.legs.forEach((x, k) => { if (+x > +ed.legs[i]) i = k; }); const w = Math.round(+ed.legs[i] - (v.len - ed.keep)); if (w > 0) { ed.legs[i] = w; drawEd(); } else { $('edMsg').className = 'warn'; $('edMsg').textContent = 'The other legs are already longer than that total.'; } }
});
// Change the shape of one surplus row, or of every piece of one bar code.
function editShape(ref) {
  const [id, i] = ref.split(':'); let k, dia, shape, dims, len, head, n = 0;
  if (id === 'need') { const x = S.needs.find(x => x.id === i), g = x.dims || legs(x.shape, x.len, x.dia, x.code).d; ({dia, shape, len} = x); dims = g; k = {code: x.code, len}; }
  else if (i === undefined) { const s = stock(id); ({dia, shape, dims, len} = s); k = {id}; head = `${s.code}, ${mm(s.qty)} surplus bars`; }
  else { const p = S.plan.find(p => p.id === id), t = p.to[i]; dia = stock(p.src).dia; shape = t[4]; len = t[3]; dims = p.asIs ? stock(p.src).dims : legs(shape, len, dia, t[0]).d; k = {code: t[0], len}; }
  if (k.code) { n = sum(S.plan.flatMap(p => p.to).filter(t => isBar({code: t[0], len: t[3]}, k.code, k.len)).map(t => t[2])) + sum(S.needs.filter(x => isBar(x, k.code, k.len)).map(openQty)); head = `${k.code}, ${mm(n)} pieces`; }
  ask(`<h2>Set shape</h2><p class="ok" style="margin:0 0 12px">${esc(head)}, D${dia}. Pick a shape, or change the bends to make your own.</p><div id="ed"></div><div class="acts"><button value="no" formnovalidate>Cancel</button><button value="yes" class="pri" id="eOk">Save shape</button></div>`, () => {
    const v = edGet(); if (v.err) return false; let err = '', o; change(() => { keepShape(v); err = reshape(k.id ? 'stock' : 'bar', k, v); if (!err) o = run(); });
    if (err) { S = JSON.parse(past.pop()); syncShapes(); save(); $('edMsg').className = 'warn'; $('edMsg').textContent = err; return false; }
    render(); const open = k.code ? sum(S.needs.filter(x => isBar(x, k.code, v.len)).map(openQty)) : 0; toast(k.id ? `Shape saved. ${o.bars ? mm(o.bars) + ' pieces matched again.' : ''}` : `Shape ${v.shape} saved. ${open ? `${mm(open)} of ${mm(n)} pieces must be ordered new.` : 'All pieces are matched to surplus.'}`);
  });
  $('dlgF').oninput = null; shapeEd({dia, shape: ANG[shape] ? shape : 'E', dims: ANG[shape] ? dims : null, keep: len}, v => $('eOk').disabled = !!v.err); if (!ANG[shape]) { ed.legs = [len]; drawEd(); }
}
// Define a new shape, define a letter met in a file (old is unknown), or change a known one.
function specShape(old = '') {
  const known = !!ANG[old], n = old ? usesOf(old) : 0;
  ask(`<h2>${known ? 'Change' : 'Define'} shape ${esc(old)}</h2><p class="ok" style="margin:0 0 4px">${known ? n ? `${mm(n)} bar types use it. They keep their total length, and get the new bends.` : 'No bar uses it yet.' : old ? `${mm(n)} bar types use this letter and will get these bends.` : 'It can then be used for every bar and in your Excel files.'} The leg lengths here only set the proportions of the drawing.</p>
  <div class="f"><label>Shape letter or code<input id="spN" maxlength="8" required value="${esc(old || freeName())}"></label><label>Description<input id="spD" maxlength="40" value="${esc(nameOf(old).replace(/ \(.*\)$/, ''))}" placeholder="e.g. Cranked bar"></label></div><div id="ed"></div><div class="acts"><button value="no" formnovalidate>Cancel</button><button value="yes" class="pri" id="eOk">Save shape</button></div>`, () => {
    const v = edGet(), name = $('spN').value.trim().toUpperCase(), bad = t => { $('edMsg').className = 'warn'; $('edMsg').textContent = t; return false; };
    if (v.err) return bad(v.err); if (!v.angs.length) return bad('Add at least one bend. Straight bars use shape E.'); if (!/^[\w-]{1,8}$/.test(name)) return bad('Use up to 8 letters or digits for the shape.'); if (name !== old && ANG[name] || name === 'E') return bad(`Shape ${name} already exists.`);
    let err = '', o; change(() => { err = setShape(old, name, v.angs, v.dims, $('spD').value.trim()); if (!err) o = run(); }); if (err) { S = JSON.parse(past.pop()); syncShapes(); save(); return bad(err); }
    render(); toast(`Shape ${name} saved.${o.bars ? ` ${mm(o.bars)} pieces matched again.` : ''}`);
  });
  $('dlgF').oninput = null; shapeEd({dia: 16, shape: known ? old : 'E', dims: known ? S.sample[old]?.map((x, i) => i % 2 ? arc(16, ANG[old][(i - 1) / 2]) : x) || legsFor(ANG[old], 16) : null, fix: old || 'new'}, v => { $('eOk').disabled = !!v.err || !v.angs.length; });
  if (!known) { ed.legs = [500, 1500]; edSet([90]); }
}
function removeShape(k) {
  const n = usesOf(k); ask(`<h2>Remove shape ${esc(k)}?</h2><p>${n ? `${mm(n)} bar types use it. They stay in the plan with their lengths, but their bends will show as not defined until you define ${esc(k)} again or give them another shape.` : 'No bar uses it.'}</p><div class="acts"><button value="no" formnovalidate>Cancel</button><button value="yes" class="pri">Remove shape</button></div>`, () => { change(() => dropShape(k)); render(); toast(`Shape ${k} removed. Undo is on this page.`); });
}
function spec() {
  $('undo2').disabled = !past.length; const M = missing(), std = S.removed.length || Object.keys(BASE).some(k => !isBase(k)); $('stdS').hidden = !std;
  const card = (k, a) => { const n = usesOf(k); return `<div class="spc">${a ? sketch(S.sample[k]?.length === 2 * a.length + 1 ? S.sample[k] : a.length ? legs(k, 5000, 16).d : [1000], a, k).replace(/<text.*?<\/text>/g, t => t.replace(/ [\d,]+</, '<')) : `<div class="sk un">Not defined</div>`}<div class="spt"><h2>${esc(k)}</h2><p>${esc(nameOf(k).replace(/ \(.*\)$/, ''))}</p><p>${a ? a.length ? `${a.length} ${a.length === 1 ? 'bend' : 'bends'}: ${a.map(x => `${Math.abs(x)}° ${x > 0 ? 'left' : 'right'}`).join(', ')}` : 'No bends' : 'Found in your files, bends unknown'}</p><p class="ok">${n ? `Used by ${mm(n)} bar ${n === 1 ? 'type' : 'types'}` : 'Not used yet'}</p><div class="acts">${k === 'E' ? '' : `<button class="sm" data-spec="${esc(k)}">${a ? 'Change' : 'Define'}</button>${a ? `<button class="sm" data-unspec="${esc(k)}">Remove</button>` : ''}`}</div></div></div>`; };
  $('specG').innerHTML = Object.keys(M).map(k => card(k, null)).join('') + Object.keys(ANG).map(k => card(k, ANG[k])).join('');
}
$('newS').onclick = () => specShape(); $('undo2').onclick = () => $('undo').onclick();
$('stdS').onclick = () => { let err = '', o; change(() => { for (const k in BASE) if (!isBase(k)) { err ||= setShape(k, k, BASE[k], legsFor(BASE[k], 16), ''); if (!err) { delete S.shapes[k]; delete S.sample[k]; delete S.names[k]; syncShapes(); } } if (!err) o = run(); }); if (err) { S = JSON.parse(past.pop()); syncShapes(); save(); } render(); toast(err || 'Standard shapes restored. Your own shapes are kept.'); };
const missing = () => { const m = {}; [...S.stock.filter(s => s.shape !== 'E' && !ANG[s.shape]), ...S.needs.filter(n => !ANG[n.shape]), ...new Map(S.plan.flatMap(p => p.to).filter(t => !ANG[t[4]]).map(t => [t[0] + t[3], {shape: t[4]}])).values()].forEach(x => m[x.shape] = (m[x.shape] || 0) + 1); return m; };
function readBar() { const v = edGet(), q = Math.floor(+$('eQty').value); return {code: $('eCode').value.trim(), dia: +$('eDia').value, shape: v.shape, angs: v.angs, dims: v.dims, len: v.len, qty: q, ok: !v.err && q >= 1, v}; }
const tabs = (m, a, b) => `<div class="acts" style="justify-content:flex-start;margin:10px 0 0"><button type="button" data-tab="one" aria-pressed="${m === 'one'}">${a}</button><button type="button" data-tab="many" aria-pressed="${m === 'many'}">${b}</button></div>`;
const many = ex => `<div class="f"><label class="wide">Rows copied from Excel, in this order: ${ex}<textarea id="eText" rows="6" style="font:14px/1.5 'IBM Plex Sans',sans-serif;padding:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:3px;width:100%" spellcheck="false"></textarea></label><label class="wide">Or read an Excel order sheet<input id="eFile" type="file" accept=".xlsx,.xls,.xlsm,.csv" style="padding:9px"></label></div>`;
// Pasted rows: code, diameter, shape, total length, quantity, then source or drawing.
const QTY = [/total cutting/i, /surplus qty/i, /total rebar/i, /^(qty|quantity|pcs|bars)/i];
// Which column holds what, from one or two header rows. Legs are columns headed a, b, c and so on.
function columns(h, h2 = []) {
  const T = Array.from({length: Math.max(h.length, h2.length)}, (_, i) => [String(h[i] ?? '').replace(/\s+/g, ' ').trim(), String(h2[i] ?? '').replace(/\s+/g, ' ').trim()]), f = re => T.findIndex(t => re.test(t[0])), leg = [];
  T.forEach((t, i) => { const c = t.find(x => /^a?[a-z]$/.test(x)); if (c) leg[LET.indexOf(c)] = i; });
  let len = f(/total length/i); if (len < 0) len = T.findIndex((t, i) => (leg.length && t.some(x => /^total( ?\(?mm\)?)?$/i.test(x))) || (/^total$/i.test(t[1]) && /length/i.test(t[0]))); if (len < 0) len = f(/length/i); if (leg.includes(len)) len = -1;
  return {code: f(/code/i), dia: f(/dia|size/i), shape: f(/shape/i), len, qty: QTY.map(f).find(i => i >= 0) ?? -1, el: f(/drawing/i), leg};
}
const num = x => +String(x ?? '').replace(/[,\s]|mm$/g, '');
const flat = (r, k) => [r[k.code], r[k.dia], r[k.shape], k.len >= 0 ? r[k.len] : '', r[k.qty], k.el >= 0 ? r[k.el] : '', Array.from(k.leg, i => i === undefined ? '' : num(r[i]) || '').join('|').replace(/\|+$/, '')].map(x => String(x ?? '').trim());
// Rows: code, diameter, shape, total length, quantity, drawing, legs. A header row may give another order and leg columns.
function parse(txt) {
  const out = []; let k = null, first = true;
  for (const line of txt.split(/\r?\n/)) {
    if (!line.trim()) continue; let c = (line.includes('\t') ? line.split('\t') : line.split(/[;,]/)).map(x => x.trim());
    if (first) { first = false; if (c.some(x => /code|^bar$/i.test(x)) && c.some(x => /dia|size/i.test(x))) { const h = columns(c); k = h.code >= 0 && h.dia >= 0 && h.qty >= 0 && (h.len >= 0 || h.leg.length) ? h : null; continue; } }
    if (k) c = flat(c, k);
    const code = (c[0].match(/\(([^)]+)\)/)?.[1] || c[0]), dia = num((c[1] || '').replace(/^[DØS]/i, '')), shape = (c[2] || 'E').toUpperCase(), qty = num(c[4]), a = ANG[shape]; let len = num(c[3]), L = (c[6] || '').split('|').map(Number); while (L.length && !L.at(-1)) L.pop();
    let bad = !code ? 'No bar code' : !DATA.uw[dia] ? 'Unknown diameter' : !(qty >= 1) ? 'No quantity' : '', d = null, note = '';
    if (!bad && L.length) {
      if (a) { d = L.length === 2 * a.length + 1 ? L : L.length === a.length + 1 ? fromCorners(L, a, dia) : null; if (!d && !(L.length === 1 && len > 0)) note = `${code}: shape ${shape} needs ${a.length + 1} legs`; } else if (L.length % 2 && L.length > 1) d = L;
      if (d && len > 0 && Math.abs(sum(d) - len) > 3) { note = `${code}: legs add up to ${mm(sum(d))} mm, but the total says ${mm(len)} mm`; d = null; }
      if (d && !(len > 0)) len = Math.round(sum(d)); if (d) { d = d.slice(); d[d.length - 1] += len - sum(d); }
    }
    if (!bad && !(len > 0)) bad = 'No length';
    if (!bad && !a) { out.push({code, dia, shape, len, qty: Math.floor(qty), dims: d || [len], exact: !!d, el: c[5] || '', note, bad: `Shape ${shape} is not set up yet`}); continue; }
    const g = bad ? {d: [0]} : d ? {d, exact: true} : legs(shape, len, dia, code); out.push({code, dia, shape, len, qty: Math.floor(qty), dims: g.d, exact: g.exact, el: c[5] || '', note, bad: bad || (g.d.some(v => v < 0) ? 'Too short for this shape' : '')});
  }
  return out;
}
async function readSheets(f) {
  await lib('vendor/xlsx.full.min.js', 'XLSX'); const wb = XLSX.read(await f.arrayBuffer()), out = [];
  for (const n of wb.SheetNames) {
    const R = XLSX.utils.sheet_to_json(wb.Sheets[n], {header: 1, raw: true, defval: ''}), h = R.findIndex(r => r.some(c => /rebar code|bar code/i.test(c)) && r.some(c => /dia|size/i.test(c))); if (h < 0) continue;
    const two = R[h + 1] && !R[h + 1].some(c => /^\(?[A-Z]+\d/.test(String(c).trim())) && !DATA.uw[+R[h + 1][R[h].findIndex(c => /dia|size/i.test(c))]], k = columns(R[h], two ? R[h + 1] : []);
    const info = re => { const r = R.slice(0, h).find(r => r.some(c => re.test(c))); return r ? String(r.slice(r.findIndex(c => re.test(c)) + 1).find(c => c !== '') ?? '') : ''; };
    const rows = R.slice(h + 1).filter(r => r[k.code] && +String(r[k.dia]).replace(/^D/i, '') && (+r[k.len] || k.leg.some(i => +r[i]))).map(r => flat(r, k).join('\t')); if (rows.length) out.push({order: info(/order no/i), what: info(/^structure/i), text: rows.join('\n')});
  }
  if (!out.length) throw Error('No bar rows were found. The sheet needs columns for rebar code, dia, shape, total length and total cutting.'); return out;
}
const readXlsx = async f => (await readSheets(f)).map(s => s.text).join('\n');
function wireMany(cb) { $('eText').oninput = cb; $('eFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; $('res').textContent = 'Reading ' + f.name; try { $('eText').value = await readXlsx(f); cb(); } catch (x) { $('res').textContent = x.message; } }; }

function addStock(mode = 'one') {
  const src = $('eSrc')?.value || '';
  ask(`<h2>Add surplus</h2>${tabs(mode, 'One bar', 'From Excel')}<div class="f"><label class="wide">Source<input id="eSrc" required value="${esc(src)}" placeholder="e.g. ROS 069"></label></div>` + (mode === 'one' ? `<div class="f">${barFields(25)}<label>Ends<select id="eTh"><option value="">Plain</option><option value="1">Threaded</option></select></label></div><div id="ed"></div>` : many('bar code, diameter, shape, total length, quantity. Copy the header row too if you have leg columns a, b, c')) + `<div id="res" role="status"></div><div class="acts"><button value="no" formnovalidate>Cancel</button><button value="yes" class="pri" id="eOk">Add to surplus</button></div>`, () => {
    const from = $('eSrc').value.trim() || 'Added surplus', L = mode === 'one' ? [readBar()] : parse($('eText').value).filter(r => !r.bad); if (!L.length || (mode === 'one' && (!L[0].ok || !L[0].code))) { $('res').textContent = 'Fill in the bar code, lengths and quantity first.'; return false; }
    commit(() => L.forEach(r => { if (r.v) keepShape(r.v); S.stock.push({id: 'N' + (++S.n), code: r.code, dia: r.dia, shape: r.shape, len: r.len, qty: r.qty, thread: mode === 'one' && !!$('eTh').value, dims: r.dims, from, cycle: 1, mine: true}); }), `${L.length} surplus ${L.length === 1 ? 'row' : 'rows'} added.`);
    ['fTo', 'fDia', 'fWaste', 'q'].forEach(i => $(i).value = ''); $('fFrom').value = from; flow();
  });
  wireTabs(addStock); if (mode === 'one') { $('dlgF').oninput = null; shapeEd({dia: 25, shape: 'E'}); }
  else { $('dlgF').oninput = null; wireMany(() => { const R = parse($('eText').value), bad = R.filter(r => r.bad); $('res').innerHTML = `<p>${R.length - bad.length} rows ready, ${wt(sum(R.filter(r => !r.bad).map(r => kg(r.dia, r.len, r.qty))))}.${bad.length ? ` ${bad.length} skipped: ${esc(bad.slice(0, 4).map(r => r.code + ' (' + r.bad + ')').join(', '))}.` : ''}</p>`; }); }
}
const wireTabs = fn => document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => fn(b.dataset.tab));

function verdict(r, c) {
  const state = c.got >= r.qty ? ['u2', 'Possible'] : c.got ? ['u4', 'Partly possible'] : ['u3', 'Not possible'];
  return `<b class="tag"><i class="${state[0]}"></i>${state[1]}</b>`;
}
const nearTxt = c => c.near ? ` ${c.near.s.code} is only ${mm(c.near.by)} mm short; using it needs the engineer's approval.` : '';
function addUse(mode = 'one', only = '') {
  const ids = only ? only.split(',') : [], s0 = only && stock(ids[0]), keepD = $('eDrw')?.value, dfl = s0 ? S.needs.map(n => [n.code, n.el, n.dia, n.shape, n.len, n.qty]).filter(d => d[2] === s0.dia && ANG[d[3]] && d[4] <= usable(s0).len).sort((a, b) => b[4] - a[4])[0] : null; let plan = [];
  const free = () => S.stock.filter(s => (!only || ids.includes(s.id))).map(s => ({s, n: left(s)})).filter(x => x.n > 0);
  const shape = dfl ? dfl[3] : 'E', d0 = dfl ? legs(dfl[3], dfl[4], dfl[2], dfl[0]).d : null;
  ask(`<h2>${only ? 'Find a use for ' + esc(s0.code) : 'Add utilization'}</h2><p class="ok" style="margin:0">Enter the bar the shop drawing asks for. The check picks the surplus bars that leave the least waste.</p>${tabs(mode, 'One bar', 'From Excel')}<div class="f"><label class="wide">Shop drawing<input id="eDrw" list="dl" required value="${esc(keepD || $('fTo').value || '')}" placeholder="Pick one or type a new title"></label><datalist id="dl">${S.drawings.map(d => opt(d.title, d.no)).join('')}</datalist></div>` + (mode === 'one' ? `<div class="f">${barFields(s0?.dia || 36, dfl ? {code: dfl[0], qty: dfl[5]} : {})}</div><div id="ed"></div>` : many('bar code, diameter, shape, total length, quantity, drawing (optional). Copy the header row too if you have leg columns a, b, c')) + `<div id="res" role="status"></div><div class="acts"><button value="no" formnovalidate>Cancel</button><button value="yes" class="pri" id="eOk" disabled>Add to plan</button></div>`, () => {
    if (!plan.length && (only || (mode === 'one' ? !readBar().ok || !readBar().code : !parse($('eText').value).some(r => !r.bad)))) return false; const el = $('eDrw').value.trim(); if (!el && (mode === 'one' || parse($('eText').value).some(r => !r.bad && !r.el))) { $('eDrw').focus(); toast('Choose a shop drawing first.'); return false; }
    if (!only) {
      const L = (mode === 'one' ? [readBar()] : parse($('eText').value).filter(r => !r.bad)).map(r => ({...r, el: r.el || el})); let o; change(() => { L.forEach(r => r.v && keepShape(r.v)); o = addNeeds(L.map(r => ({...r, dims: mode === 'one' || r.exact ? r.dims : null})), null); });
      ['fTo', 'fDia', 'fWaste', 'fFrom'].forEach(i => $(i).value = ''); $('q').value = mode === 'one' && o.bars ? L[0].code : ''; location.hash = 'flow'; render(); toast(`${mm(o.bars)} pieces planned from surplus${o.ret ? `, ${mm(o.ret)} pieces of reusable scrap added to surplus` : ''}.`); return;
    }
    const first = plan[0].to[0][0], n = plan.length;
    commit(() => { if (mode === 'one') keepShape(edGet()); plan.forEach(p => { const {dims, ...q} = p; if (!q.to[0][1]) q.to[0][1] = el; if (dims) S.legs[q.to[0][0]] = dims; if (!S.drawings.some(d => d.title === q.to[0][1])) S.drawings.push({id: 'D' + (++S.n), title: q.to[0][1], no: '', file: ''}); S.plan.push({...q, id: 'U' + String(++S.n).padStart(3, '0'), done: 0}); }); }, `${n} cutting ${n === 1 ? 'pattern' : 'patterns'} added.`);
    ['fTo', 'fDia', 'fWaste', 'fFrom'].forEach(i => $(i).value = ''); $('q').value = mode === 'one' ? first : ''; if (mode !== 'one') $('fTo').value = el; location.hash = 'flow'; render();
  });
  wireTabs(m => addUse(m, only));
  const one = () => {
    const r = readBar(); $('eOk').disabled = true; plan = []; if (!r.ok) { $('res').innerHTML = '<p class="ok">Enter every length to run the check.</p>'; return; }
    r.el = ''; const c = check(r, free()); plan = c.lines.map(l => ({...l, dims: r.dims.length > 1 ? r.dims : null})); $('eOk').disabled = !r.code || (only && !plan.length); $('eOk').textContent = only || c.got ? 'Add to plan' : 'Keep on the order list';
    let uw_ = 0, ww = 0; c.lines.forEach(l => { const s = stock(l.src); uw_ += kg(r.dia, r.len, l.to[0][2]); ww += kg(r.dia, s.len, l.bars); }); ww -= uw_;
    $('res').innerHTML = `<p style="margin:4px 0 10px">${verdict(r, c)} ${esc(c.why)}${esc(c.got < r.qty ? nearTxt(c) : '')}${c.got ? ` Uses ${wt(uw_)}, leaves ${wt(ww)}.` : ''}</p>` + c.lines.slice(0, 5).map(l => { const s = stock(l.src), g = segs(l, s); return `<div style="margin-bottom:14px"><p style="margin:0;font-size:14px"><b>${mm(l.bars)} × ${esc(s.code)}</b>, ${mm(s.len)} mm. ${esc(l.op)}, ${g.filter(x => x.use).length} per bar.</p><div class="cut" style="height:26px">${g.map(x => `<div class="${x.use ? 'u1' : marked(l, x) ? 'w-r' : 'w-s'}" style="flex:${x.len} 1 0">${x.len / s.len > .14 ? mm(x.len) : ''}</div>`).join('')}</div>${g.some(x => !x.use) ? `<div class="box" style="margin-top:6px">${g.filter(x => !x.use).map(x => wasteRow(l, x, s, false)).join('')}</div>` : '<p class="ok" style="margin:4px 0 0;font-size:14px">No waste.</p>'}</div>`; }).join('') + (c.lines.length > 5 ? `<p class="ok">and ${c.lines.length - 5} more surplus rows</p>` : '');
  };
  const bulk = () => {
    const R = parse($('eText').value), pool = free(); plan = []; const res = new Map(); R.filter(r => !r.bad).sort((a, b) => b.len - a.len).forEach(r => { const c = check(r, pool); res.set(r, c); plan.push(...c.lines.map(l => ({...l, dims: r.exact && r.dims.length > 1 ? r.dims : null}))); });
    $('eOk').disabled = !R.some(r => !r.bad); $('eOk').textContent = 'Add these bars'; const ok = [...res].filter(([r, c]) => c.got >= r.qty).length, part = [...res].filter(([r, c]) => c.got && c.got < r.qty).length, w = sum(plan.map(l => sum(segs(l, stock(l.src)).filter(x => !x.use).map(x => kg(stock(l.src).dia, x.len, l.bars)))));
    $('res').innerHTML = R.length ? `<p>${ok} possible, ${part} partly, ${R.length - ok - part} not possible. ${plan.length ? `The possible bars leave ${wt(w)} of scrap.` : 'The free surplus cannot make any of these.'}</p><div class="scroll" style="max-height:300px;overflow:auto"><table><tr><th>Bar</th><th>Dia</th><th>Length</th><th>Qty</th><th class="l">Result</th></tr>${R.map(r => { const c = res.get(r); return `<tr><td>${esc(r.code)}</td><td>${r.dia || ''}</td><td>${r.len ? mm(r.len) : ''}</td><td>${r.qty || ''}</td><td class="l">${c ? verdict(r, c) + ` <span class="ok">${esc(c.got ? [...new Set(c.lines.map(l => stock(l.src).code))].join(', ') + (c.got < r.qty ? `, ${c.got} of ${r.qty}` : '') : c.why + nearTxt(c))}</span>` : `<span class="warn">${esc(r.bad)}</span>`}</td></tr>`; }).join('')}</table></div>` : '';
  };
  if (mode === 'one') { $('dlgF').oninput = one; shapeEd({dia: s0?.dia || 36, shape, dims: d0}, one); }
  else { $('dlgF').oninput = null; wireMany(bulk); }
}
$('addStock').onclick = () => addStock(); $('addUse').onclick = () => addUse();

/* ---------- automatic file intake ---------- */
// Bar list rows on a shop drawing: (code)D16-200, mark, size, shape, leg lengths, total mm, kg/m, quantities, total kg.
const ROW = /\(([^()]{1,20})\)\s*\d*D\d+\S*\s+(?:([a-z]{1,2})\s+)?(\d+(?:\.\d+)?)\s+([A-Z]\d?)\s+((?:\d+\s+)+)mm\s+([\d.]+)\s+((?:\d+\s+){1,3})([\d.,]+)\s*kg/g;
async function readPdf(f, say) {
  const B = 'vendor/'; await lib(B + 'pdf.min.js', 'pdfjsLib'); await lib(B + 'pdf.worker.min.js', 'pdfjsWorker'); pdfjsLib.GlobalWorkerOptions.workerSrc = B + 'pdf.worker.min.js';
  const doc = await pdfjsLib.getDocument({data: await f.arrayBuffer(), verbosity: 0, isEvalSupported: false}).promise, seen = new Map(); let text = 0, bad = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    say(`Reading page ${n} of ${doc.numPages}`); const pg = await doc.getPage(n), vp = pg.getViewport({scale: 1}), it = (await pg.getTextContent()).items.filter(i => i.str.trim()).map(i => { const p = vp.convertToViewportPoint(i.transform[4], i.transform[5]); return {x: p[0], y: p[1], s: i.str}; }).sort((a, b) => a.y - b.y), lines = [];
    text += it.length; for (const i of it) { const l = lines.at(-1); l && i.y - l.y < 3 ? l.a.push(i) : lines.push({y: i.y, a: [i]}); }
    for (const l of lines) for (const m of l.a.sort((a, b) => a.x - b.x).map(i => i.s).join(' ').replace(/\s+/g, ' ').matchAll(ROW)) {
      const v = m[5].trim().split(' ').map(Number), len = v.pop(), qty = +m[7].trim().split(' ').at(-1), dia = Math.round(+m[3]), w = +m[8].replace(/,/g, '');
      if (Math.abs(len * m[6] * qty / 1000 - w) > 1.2) { bad++; continue; } // the printed weight must agree with length and quantity
      let d = v.slice(); while (d.length > 1 && !d.at(-1)) d.pop(); const fits = d.length % 2 === 1 && Math.abs(sum(d) - len) < 3; let sh = m[4];
      if (fits && d.length > 1) { d[d.length - 1] += len - sum(d); if (ANG[sh] && ANG[sh].length !== (d.length - 1) / 2) sh = d.length === 3 ? 'A' : d.length === 5 ? 'C' : sh; }
      const code = m[1].trim() + (m[2] || ''), key = [code, dia, len].join(), o = seen.get(key);
      if (o) { if (o.page === n) o.qty += qty; else { o.qty = Math.max(o.qty, qty); } } // a detail sheet repeats rows of the main list
      else seen.set(key, {code, dia, shape: sh, len, qty, dims: fits && (!ANG[sh] || ANG[sh].length === (d.length - 1) / 2) ? d : null, page: n});
    }
  }
  return {rows: [...seen.values()].filter(r => r.qty > 0 && r.len > 0), text, bad};
}
const titleOf = n => { const no = (n.match(/\bR\d+\b/) || [''])[0]; return {no, title: n.replace(/\.[a-z]+$/i, '').replace(/^\d{4}\.\d{2}\.\d{2}\s*-?\s*/, '').replace(/\s*\b(R\d+|For (Info|Cons|Appro\w*)\.?)(?=\s|$)/gi, '').replace(/\s+/g, ' ').trim()}; };
// Put bars on the needed list and plan them at once. A bar already on the list for the same drawing is updated.
function addNeeds(L, file) {
  for (const r of L) {
    if (!S.drawings.some(d => d.title === r.el)) S.drawings.push({id: 'D' + (++S.n), title: r.el, no: '', file: ''});
    const old = S.needs.find(n => n.el === r.el && same(n.code, r.code) && Math.abs(n.len - r.len) < 3), v = {code: r.code, el: r.el, dia: r.dia, shape: r.shape, len: r.len, qty: r.qty, dims: r.dims, file};
    if (old && file) { if (old.net) { const g = sum(S.plan.filter(p => !p.need).flatMap(p => p.to).filter(t => same(t[0], old.code) && t[1] === old.el && Math.abs(t[3] - old.len) < 3).map(t => t[2])); v.qty = Math.max(old.qty, r.qty - g); v.net = true; } Object.assign(old, v, {hold: false}); }
    else S.needs.push({id: 'Q' + (++S.n), ...v, net: !file});
  }
  return run();
}
const notes = L => { const N = L.filter(r => r.note); return N.length ? ` Check ${N.length} ${N.length === 1 ? 'row' : 'rows'}: ${N.slice(0, 3).map(r => r.note).join('; ')}${N.length > 3 ? '; and more' : ''}. Their legs are estimated.` : ''; };
const st = {busy: null};
function say(t) { st.busy = t; logView(); }
function surplusIn(L, e) {
  let n = 0, dup = 0, w = 0, odd = 0, from = ''; const had = S.stock.slice();
  for (const r of L) {
    if (r.bad && !/not set up/.test(r.bad)) { odd++; continue; }
    if (had.some(x => !x.parent && x.dia === r.dia && x.code.split(' / ').some(c => same(c, r.code)) && Math.abs(x.len - r.len) < 2)) { dup++; continue; }
    S.stock.push({id: 'N' + (++S.n), code: r.code, dia: r.dia, shape: r.shape, len: r.len, qty: r.qty, thread: false, dims: r.dims, from: r.from, cycle: 1, mine: true}); n++; w += kg(r.dia, r.len, r.qty); from = r.from;
  }
  const out = run(), open = S.needs.some(x => openQty(x)); st.focus = out.bars ? {from} : {};
  Object.assign(e, {kind: 'Surplus', ok: n > 0, text: `${mm(n)} surplus rows added, ${wt(w)}.${dup ? ` ${mm(dup)} rows were already in surplus and were not added twice.` : ''}${odd ? ` ${mm(odd)} rows were skipped because their length, size or quantity could not be read.` : ''} ${out.bars ? `Matched ${mm(out.bars)} pieces of the future plan` : open ? 'No bar in the future plan fits this surplus yet' : 'Upload the future plan to match it'}${out.ret ? `, and ${mm(out.ret)} pieces of reusable scrap went back to surplus` : ''}.`});
}
async function intake(files, o = {}) {
  for (const f of files) {
    say(`Reading ${f.name}`); const e = {name: f.name, at: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}; await new Promise(r => setTimeout(r, 30));
    try {
      if (/\.pdf$/i.test(f.name) || f.type.startsWith('image/')) {
        const T = titleOf(f.name), el = o.el || T.title, pdf = !f.type.startsWith('image/'), r = pdf ? await readPdf(f, t => say(`${f.name}: ${t.toLowerCase()}`)) : {rows: [], text: 0};
        if (o.as === 'surplus') { if (!r.rows.length) throw Error('No bar list with readable text was found in this PDF. Upload the surplus as Excel.'); change(() => { surplusIn(r.rows.map(x => ({...x, dims: x.dims || legs(x.shape, x.len, x.dia).d, from: T.title})), e); S.log.unshift(e); S.log.length = Math.min(S.log.length, 8); }); st.last = f; continue; }
        let d = S.drawings.find(d => d.title === el); const id = d?.id || 'D' + Date.now(); await putFile(id, f); let out;
        change(() => { if (!d) S.drawings.push(d = {id, title: el, no: '', file: ''}); d = S.drawings.find(x => x.id === id); d.file = f.name; if (T.no && !d.no) d.no = T.no; out = r.rows.length ? addNeeds(r.rows.map(x => ({...x, el})), f.name) : null; Object.assign(e, need(el, f.name, r, out, pdf)); S.log.unshift(e); S.log.length = Math.min(S.log.length, 8); }); selD = id;
      } else if (/\.(xlsx|xlsm|xls|csv)$/i.test(f.name)) {
        const sh = await readSheets(f), sur = o.as ? o.as === 'surplus' : sh.some(s => /ROS/i.test(s.order)) || /ROS/i.test(f.name);
        change(() => {
          if (sur) {
            const L = sh.flatMap(x => { const m = x.order.match(/(\d+)\s*-?\s*ROS|ROS\s*-?\s*(\d+)/i), from = m ? 'ROS ' + String(+(m[1] || m[2])).padStart(3, '0') : titleOf(f.name).title; return parse(x.text).map(r => ({...r, from})); }); surplusIn(L, e); e.text += notes(L); e.swap = 'needed';
          } else {
            const L = sh.flatMap(s => parse(s.text).filter(r => !r.bad || /not set up/.test(r.bad)).map(r => ({...r, el: o.el || r.el || s.what || titleOf(f.name).title, dims: r.exact && r.dims.length > 1 ? r.dims : null}))), out = addNeeds(L, f.name); Object.assign(e, need(L[0]?.el || f.name, f.name, {rows: L}, out, true), {swap: 'surplus'}); e.text += notes(L);
          }
          S.log.unshift(e); S.log.length = Math.min(S.log.length, 8);
        }); st.last = f;
      } else throw Error('Use a PDF shop drawing or an Excel order sheet.');
    } catch (x) { console.error(x); S.log.unshift({...e, kind: 'Not read', ok: false, text: x.message}); save(); }
  }
  st.busy = null; const F = st.focus; st.focus = null;
  if (F) { ['fDia', 'fWaste', 'q'].forEach(i => $(i).value = ''); render(); $('fFrom').value = F.from || ''; $('fTo').value = F.to || ''; shown = 12; }
  render();
}
function need(el, file, r, out, pdf) {
  st.focus = out?.bars ? {to: el} : {};
  if (!r.rows.length) return {kind: 'Future plan', ok: false, text: pdf && r.text > 200 ? 'The file is attached, but no bar list table was found in it.' : 'The file is attached, but it is a scanned picture with no readable text. Add its bar list as Excel, or export the PDF from the drawing software.'};
  const N = S.needs.filter(n => n.file === file && n.el === el || n.file === file), q = sum(N.map(n => n.qty)), op = sum(N.map(openQty)), why = {}; N.filter(n => openQty(n)).forEach(n => why[n.why] = (why[n.why] || 0) + 1); const top = Object.entries(why).sort((a, b) => b[1] - a[1])[0];
  return {kind: 'Future plan', ok: true, text: `${mm(N.length)} bar types read, ${mm(q)} pieces. ${mm(q - op)} matched to surplus${op ? `, ${mm(op)} must be ordered new. ${top[1] > 1 ? 'Main reason' : 'Reason'}: ${top[0]}` : '.'}${out?.ret ? ` ${mm(out.ret)} pieces of reusable scrap went back to surplus.` : ''}${r.bad ? ` ${r.bad} rows were left out because their printed weight does not match.` : ''}`};
}
function logView() {
  $('undef').innerHTML = Object.entries(missing()).map(([k, n]) => `<p><b>Shape ${esc(k)} is not defined.</b> ${mm(n)} bar ${n === 1 ? 'type uses' : 'types use'} it, so its bends are unknown. <button class="sm" data-define="${esc(k)}">Define shape ${esc(k)}</button></p>`).join('');
  $('auto').checked = S.auto; $('busy').hidden = !st.busy; $('busy').textContent = st.busy || '';
  $('log').innerHTML = S.log.slice(0, 4).map((l, i) => `<li><span class="tag"><i class="${l.ok ? 'u2' : 'u3'}"></i>${esc(l.kind)}</span><div><b>${esc(l.name)}</b> <span class="ok">${esc(l.at)}</span><br>${esc(l.text)}${i === 0 && l.swap && st.last?.name === l.name ? ` <button class="lnk" data-swap="${l.swap}">${l.swap === 'needed' ? 'This is the future plan, not surplus' : 'This is surplus, not the future plan'}</button>` : ''}</div></li>`).join('');
}
function needList(f = $('fTo').value) { return S.needs.map(n => ({n, q: openQty(n)})).filter(x => x.q > 0 && (!f || x.n.el === f)).map(x => ({...x, w: kg(x.n.dia, x.n.len, x.q)})).sort((a, b) => b.w - a.w); }
function needsView() {
  logView(); const L = needList(''), M = needList();
  $('needS').textContent = `Still to order new: ${mm(M.length)} bar types, ${wt(sum(M.map(x => x.w)))}`; $('needBox').hidden = !L.length;
  $('needT').innerHTML = '<tr><th>Bar</th><th class="l">Shape</th><th class="l">Shop drawing</th><th>Dia</th><th>Length, mm</th><th>Pcs</th><th>Weight</th><th class="l">Why surplus cannot be used</th></tr>' + M.slice(0, 150).map(({n, q, w}) => `<tr><td>${esc(n.code)}</td><td class="l"><button class="gb" data-shape="need:${n.id}" aria-label="Change shape of ${esc(n.code)}" data-tip="Change shape">${glyph(n.shape, n.dims || legs(n.shape, n.len, n.dia, n.code).d)}</button></td><td class="l">${esc(n.el)}</td><td>${n.dia}</td><td>${mm(n.len)}</td><td>${mm(q)}</td><td>${wt(w)}</td><td class="l">${n.hold ? `Removed from the plan by hand. <button class="lnk" data-retry="${n.id}">Plan it again</button>` : esc(n.why) + (n.near ? ' ' + esc(n.near) : '')}</td></tr>`).join('') + (M.length > 150 ? `<tr><td colspan="8" class="l">and ${mm(M.length - 150)} more. Pick a shop drawing above to narrow the list.</td></tr>` : '');
}
$('inFiles').onchange = e => { const L = [...e.target.files], as = $('inFiles').dataset.as; e.target.value = ''; intake(L, {as}); };
const zone = e => e.target.closest?.('.drop'), mark = z => document.querySelectorAll('.drop').forEach(d => d.classList.toggle('over', d === z));
addEventListener('dragover', e => { e.preventDefault(); mark(zone(e)); }); addEventListener('dragleave', e => { if (!e.relatedTarget) mark(null); });
addEventListener('drop', e => { e.preventDefault(); mark(null); const L = [...(e.dataTransfer?.files || [])], z = zone(e); if (!L.length) return; if (!z) return toast('Drop the file on Surplus or on Future rebar plan.'); intake(L, {as: z.dataset.as}); });
const clearAll = () => ask(`<h2>Clear all bars and drawings?</h2><p>This removes the surplus, the plan and the shop drawing list for everyone in this project. Your shapes stay.</p><div class="acts"><button value="no" formnovalidate>Cancel</button><button value="yes" class="pri">Clear everything</button></div>`, () => commit(() => Object.assign(S, {stock: [], plan: [], needs: [], drawings: [], log: [], legs: {}, good: {}}), 'Cleared. Undo brings everything back.'));

/* ---------- events and routing ---------- */
addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, P = id => S.plan.find(p => p.id === id);
  if (d.export) exportPage(b);
  else if (d.mark) { const o = scraps().find(o => o.key === d.mark); if (o) setMarks([o], !o.good); }
  else if (d.shop) { cur = d.shop; location.hash = 'workshop'; }
  else if (d.open) { open.add(d.open); flow(); }
  else if (d.assign) addUse('one', d.assign);
  else if (d.del) commit(() => S.stock = S.stock.filter(s => s.id !== d.del), 'Surplus row deleted.');
  else if (d.step) shop && go(+d.step);
  else if (d.drw) { selD = d.drw; drawings(); }
  else if (d.pick) { $('inFiles').dataset.as = d.pick; $('inFiles').click(); }
  else if (d.swap) { const f = st.last; S = JSON.parse(past.pop()); syncShapes(); intake([f], {as: d.swap}); }
  else if (d.retry) commit(() => { S.needs.find(n => n.id === d.retry).hold = false; if (!S.auto) run(); });
  else if (d.att) { $('file').dataset.id = d.att; $('file').click(); }
  else if (d.barshape) { const p = P(cur), g = sequence(p).groups[d.barshape], i = p.to.findIndex(t => t[0] === g.code); editShape(p.id + ':' + i); }
  else if (d.shape) editShape(d.shape);
  else if (d.define) specShape(d.define);
  else if (d.spec) specShape(d.spec);
  else if (d.unspec) removeShape(d.unspec);
  else if (b.id === 'rm') { const p = P(cur); if (rets(p).some(id => usedBars(id))) return toast('Its scrap is already used in another pattern. Remove that pattern first.'); commit(() => { S.plan = S.plan.filter(x => x !== p); const n = S.needs.find(n => n.id === p.need); if (n) n.hold = true; S.stock = S.stock.filter(s => !rets(p).includes(s.id)); }, 'Removed. The bars are free again.'); location.hash = 'flow'; }
});
addEventListener('change', e => { if (e.target.id === 'done') { const p = S.plan.find(p => p.id === cur); commit(() => p.done = Math.max(0, Math.min(p.bars, Math.floor(+e.target.value || 0)))); } });
$('undo').onclick = () => { if (past.length) { S = JSON.parse(past.pop()); syncShapes(); save(); render(); } };
$('auto').onchange = e => commit(() => S.auto = e.target.checked, e.target.checked ? 'Automatic planning is on.' : 'Automatic planning is off.');
$('more').onclick = () => { shown += 15; flow(); };
['q', 'fDia', 'fSort', 'fFrom', 'fTo', 'fWaste'].forEach(i => $(i).oninput = () => { shown = 12; flow(); });
addEventListener('pointermove', e => { const t = e.target.closest?.('[data-tip]'), p = $('tip'); p.hidden = !t; if (t) { p.textContent = t.dataset.tip; p.style.left = Math.min(innerWidth - p.offsetWidth - 8, e.clientX + 12) + 'px'; p.style.top = e.clientY + 16 + 'px'; } });
new MutationObserver(() => shop?.theme()).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']}); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => shop?.theme());
const V = {flow, unused, scrap, workshop, drawings, specification: spec, statistics: stats, project: () => projectPage()};
function render() { if (!cloud.ready) return; if (location.hash === '#reuse') return location.replace('#scrap'); const v = V[location.hash.slice(1)] ? location.hash.slice(1) : 'flow'; for (const k in V) $('v-' + k).hidden = k !== v; document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); if (shop && v !== 'workshop') shop.playing = false; V[v](); }
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
cloud.start();
