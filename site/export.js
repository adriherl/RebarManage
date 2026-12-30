// Excel files of the Material flow, Not used yet and Scrap pages. Each file holds what the page shows with its filters, all rows included.
const NAVY = 'FF17324D', PALE = 'FFF1F3F5', LINE = 'FFC9CED3', GREY = 'FF5C6670', FONT = 'Arial';
const colName = n => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };

// The small shape drawing as a picture, made once per shape.
async function shapePic(cache, {shape, dims, angs}) {
  const svg = glyph(shape, dims, angs); if (cache.has(svg)) return cache.get(svg);
  const img = new Image(), W = 200, H = 144, text = svg.replace('<svg class="g"', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" color="#14181c" font-family="Arial"`).replace('<path ', '<path fill="none" stroke="#14181c" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ');
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text); await img.decode();
  const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(img, 0, 0, W, H); const out = c.toDataURL('image/png'); cache.set(svg, out); return out;
}

// cols: {h, w, k, f: number format, g: group heading, sum: total below, wrap}. A cell in column type 'pic' holds {shape, dims, angs}.
// ExcelJS mixes up pictures when one image is used twice in a row, so each picture is stored twice and the two take turns.
async function addSheet(wb, pics, {name, title, notes = [], cols, rows, wide}) {
  const grouped = cols.some(c => c.g), top = 2 + notes.length + 2, head = top + (grouped ? 1 : 0), last = head + rows.length, n = cols.length;
  const ws = wb.addWorksheet(name, {views: [{state: 'frozen', ySplit: head, showGridLines: false}], pageSetup: {paperSize: wide ? 8 : 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${top}:${head}`, margins: {left: .4, right: .4, top: .5, bottom: .6, header: .3, footer: .3}}, headerFooter: {oddFooter: '&L&8&A&R&8Page &P of &N'}});
  cols.forEach((c, i) => ws.getColumn(i + 1).width = c.w); const line = {style: 'thin', color: {argb: LINE}}, dark = {style: 'thin', color: {argb: GREY}};
  const put = (r, v, font) => { const x = ws.getCell(r, 1); x.value = v; x.font = {name: FONT, size: 10, ...font}; };
  put(1, title, {size: 16, bold: true}); ws.getRow(1).height = 24; put(2, `${$('pName').textContent.trim() || 'Rebar Management'}. Exported on ${new Date().toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'})}.`); notes.forEach((t, i) => put(3 + i, t, {color: {argb: GREY}}));
  const hd = (x, v) => { x.value = v; x.font = {name: FONT, size: 10, bold: true, color: {argb: 'FFFFFFFF'}}; x.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: NAVY}}; x.alignment = {vertical: 'middle', horizontal: 'center', wrapText: true}; x.border = {left: line, right: line, top: line, bottom: line}; };
  cols.forEach((c, i) => hd(ws.getCell(head, i + 1), c.h)); ws.getRow(head).height = 42;
  if (grouped) for (let i = 0; i < n;) { let j = i; while (j + 1 < n && cols[j + 1].g === cols[i].g) j++; for (let k = i; k <= j; k++) hd(ws.getCell(top, k + 1), k === i ? cols[i].g : null); if (j > i) ws.mergeCells(top, i + 1, top, j + 1); i = j + 1; }
  for (const [i, r] of rows.entries()) {
    const row = ws.getRow(head + 1 + i), h = Math.max(30, ...cols.filter(c => c.wrap).map(c => 13 * Math.ceil(String(r[c.k] ?? '').length / (c.w * 1.05)) + 4)); row.height = h;
    for (const [j, c] of cols.entries()) {
      const x = row.getCell(j + 1), v = r[c.k]; x.border = {top: r.first ? dark : line, bottom: line, left: line, right: line};
      if (c.pic) { if (v) { const png = await shapePic(pics.cache, v), two = pics.ids.get(png) || [0, 1].map(() => wb.addImage({base64: png, extension: 'png'})), id = two[0] === pics.last ? two[1] : two[0]; pics.ids.set(png, two); pics.last = id; const y = (h * 4 / 3 - 36) / 2, at = (px, py) => ({nativeCol: j, nativeColOff: px * 9525, nativeRow: head + i, nativeRowOff: Math.round(py * 9525)}); ws.addImage(id, {tl: at(7, y), br: at(57, y + 36), editAs: 'twoCell'}); } continue; }
      x.value = v ?? null; x.numFmt = c.f || 'General'; const num = typeof v === 'number'; x.alignment = {vertical: 'middle', horizontal: num ? 'right' : c.mid ? 'center' : 'left', wrapText: !!c.wrap, indent: c.mid ? 0 : 1};
      x.font = {name: FONT, size: 10, bold: !!c.b, italic: !!(c.leg && r['est' + (c.g || '')]), color: {argb: c.id && r.again ? GREY : 'FF14181C'}};
    }
  }
  if (rows.length) {
    ws.autoFilter = {from: {row: head, column: 1}, to: {row: last, column: n}};
    cols.forEach((c, i) => { const x = ws.getCell(last + 1, i + 1); x.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: PALE}}; x.border = {top: dark, bottom: dark}; x.font = {name: FONT, size: 10, bold: true}; x.alignment = {vertical: 'middle', indent: 1}; if (c.sum) { const L = colName(i + 1); x.value = {formula: `SUBTOTAL(109,${L}${head + 1}:${L}${last})`, result: sum(rows.map(r => r[c.k] || 0))}; x.numFmt = c.f; x.alignment.horizontal = 'right'; } });
    ws.getCell(last + 1, 1).value = 'Total of the rows shown'; ws.getRow(last + 1).height = 22;
  }
  ws.pageSetup.printArea = `A1:${colName(n)}${last + (rows.length ? 1 : 0)}`; return ws;
}

const INT = '#,##0', KG = '#,##0.0', shapeText = k => !k ? 'Bent' : [k, nameOf(k).replace(/ \(.*\)$/, '')].filter(Boolean).join(', ');
// Leg columns a, b, c... for a list of bars, as many as its longest bar has.
const legCols = L => Array.from({length: Math.max(1, ...L.map(d => d.length))}, (_, i) => ({h: LET[i], k: 'leg ' + LET[i], w: 8, f: INT, leg: true}));
const legVals = (d, g = 'leg ') => Object.fromEntries(d.map((v, i) => [g + LET[i], Math.round(v)]));
const LEGS = 'Lengths in mm. Straight parts are a, c, e and so on. Bends between them are b, d and so on, measured along the bend.', EST = 'Leg lengths in italics are estimated from the total length until the shape is set.';
const filterNote = L => { const F = L.filter(x => x[1]).map(([k, v]) => `${k} ${v}`); return F.length ? [`Filters used: ${F.join('; ')}.`] : []; }, picked = id => $(id).value ? $(id).selectedOptions[0].textContent : '';

const BOOKS = {
  flow: {title: 'Material flow', async fill(wb, pics) {
    const G = flowList(), T = totals(), [A, B, C] = ['Surplus', 'Utilized', 'Scrap'], notes = filterNote([['search', $('q').value.trim()], ['diameter', picked('fDia')], ['source', picked('fFrom')], ['shop drawing', picked('fTo')], ['scrap', picked('fWaste')]]);
    const three = (d, g) => ({...legVals(d.slice(0, 3), g), [g + 'more']: d.slice(3).map((v, i) => `${LET[i + 3]} ${mm(v)}`).join(', ') || null});
    const lines = L => L.flatMap(({s, ps}) => {
      const id = {code: s.code, from: s.from, sdia: s.dia, slen: Math.round(s.len)}, own = {first: true, sqty: s.qty, sleft: left(s), skg: kg(s.dia, s.len, s.qty), spic: {shape: s.shape, dims: s.dims}, sshape: shapeText(s.shape), ...three(s.dims, A)}, out = [];
      for (const p of ps) {
        const W = kinds(p); for (let i = 0; i < Math.max(p.to.length, W.length); i++) {
          const r = {...id}, t = p.to[i], o = W[i]; if (!i) Object.assign(r, {pat: p.id, op: p.op, bars: p.bars});
          if (t) { const g = p.asIs ? {d: s.dims, exact: true} : legs(t[4], t[3], s.dia, t[0]); Object.assign(r, {bar: t[0], drw: t[1], upic: {shape: t[4], dims: g.d}, ushape: shapeText(t[4]), ulen: Math.round(t[3]), uqty: t[2], ukg: kg(s.dia, t[3], t[2]), ['est' + B]: !g.exact}, three(g.d, B)); }
          if (o) { const b = backOf(p, o.w), all = p.bars * o.n, free = b ? left(b) : all; Object.assign(r, {wpic: {shape: scrapShape(o.w), dims: o.w.dims, angs: o.w.angs}, wlen: Math.round(o.w.len), wqty: free, wkg: kg(s.dia, o.w.len, free), state: free < all ? `${mm(all - free)} of ${mm(all)} used again` : marked(p, o.w) ? 'Reusable' : 'Scrap'}, three(cutDims(o.w), C)); }
          out.push(r);
        }
      }
      if (!out.length) out.push({...id}); Object.assign(out[0], own); out.slice(1).forEach(r => r.again = true); return out;
    });
    const cols = R => [
      {h: 'Bar code', k: 'code', w: 23, g: A, b: true, id: true}, {h: 'Source', k: 'from', w: 18, g: A, id: true}, {h: 'Shape', k: 'spic', w: 8.5, g: A, pic: true}, {h: 'Shape type', k: 'sshape', w: 14, g: A}, {h: 'Dia', k: 'sdia', w: 6, g: A, id: true}, ...['a', 'b', 'c'].map(x => ({h: x, k: A + x, w: 8, f: INT, g: A})), {h: 'Further legs', k: A + 'more', w: 15, g: A}, {h: 'Total length', k: 'slen', w: 9, f: INT, g: A, id: true}, {h: 'Pcs', k: 'sqty', w: 7, f: INT, g: A, sum: true}, {h: 'Pcs not used yet', k: 'sleft', w: 9, f: INT, g: A, sum: true}, {h: 'Weight, kg', k: 'skg', w: 11, f: KG, g: A, sum: true},
      {h: 'Pattern', k: 'pat', w: 9, g: B}, {h: 'Bars cut or used', k: 'bars', w: 8, f: INT, g: B, sum: true}, {h: 'How it is made', k: 'op', w: 24, g: B, wrap: true}, {h: 'Bar code', k: 'bar', w: 14, g: B, b: true}, {h: 'Shop drawing', k: 'drw', w: 22, g: B, wrap: true}, {h: 'Shape', k: 'upic', w: 8.5, g: B, pic: true}, {h: 'Shape type', k: 'ushape', w: 15, g: B}, ...['a', 'b', 'c'].map(x => ({h: x, k: B + x, w: 8, f: INT, g: B, leg: true})), {h: 'Further legs', k: B + 'more', w: 26, g: B, wrap: true, leg: true}, {h: 'Total length', k: 'ulen', w: 9, f: INT, g: B}, {h: 'Pcs', k: 'uqty', w: 7, f: INT, g: B, sum: true}, {h: 'Weight, kg', k: 'ukg', w: 11, f: KG, g: B, sum: true},
      {h: 'Shape', k: 'wpic', w: 8.5, g: C, pic: true}, ...['a', 'b', 'c'].map(x => ({h: x, k: C + x, w: 8, f: INT, g: C})), {h: 'Further legs', k: C + 'more', w: 15, g: C}, {h: 'Total length', k: 'wlen', w: 9, f: INT, g: C}, {h: 'Pcs', k: 'wqty', w: 7, f: INT, g: C, sum: true}, {h: 'Weight, kg', k: 'wkg', w: 11, f: KG, g: C, sum: true}, {h: 'Status', k: 'state', w: 16, g: C}
    ].filter(c => c.h !== 'Further legs' || R.some(r => r[c.k]));
    const now = lines(G.filter(x => !x.s.parent)), again = lines(G.filter(x => x.s.parent)), need = needList().map(({n, q, w}) => { const g = n.dims ? {d: n.dims, exact: true} : legs(n.shape, n.len, n.dia, n.code); return {code: n.code, drw: n.el, pic: {shape: n.shape, dims: g.d}, shape: shapeText(n.shape), dia: n.dia, len: Math.round(n.len), qty: q, kg: w, est: !g.exact, why: n.hold ? 'Removed from the plan by hand.' : [n.why, n.near].filter(Boolean).join(' '), all: g.d, ...legVals(g.d)}; });
    const ws = wb.addWorksheet('Summary', {views: [{showGridLines: false}], pageSetup: {paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0}}); ws.columns = [{width: 34}, {width: 16}, {width: 18}]; const F = {name: FONT, size: 10};
    [['Material flow'], [`${$('pName').textContent.trim() || 'Rebar Management'}. Exported on ${new Date().toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'})}.`], [], ['Whole project', 'Weight, kg', 'Share of surplus'], ['Surplus received', T.sur, 1], ['Utilized', T.use, T.use / (T.sur || 1)], ['Scrap', T.scr, T.scr / (T.sur || 1)], ['  of which marked reusable', T.mark, T.mark / (T.sur || 1)], ['Not used yet', T.idle, T.idle / (T.sur || 1)]].forEach((v, i) => { const r = ws.addRow(v); r.height = i ? 18 : 24; r.eachCell((x, c) => { x.font = i ? i === 3 ? {...F, bold: true, color: {argb: 'FFFFFFFF'}} : F : {name: FONT, size: 16, bold: true}; if (i === 3) x.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: NAVY}}; if (i > 3) x.border = {bottom: {style: 'thin', color: {argb: LINE}}}; if (c > 1) { x.numFmt = c === 2 ? KG : '0.0%'; x.alignment = {horizontal: 'right'}; } }); });
    await addSheet(wb, pics, {name: 'Material flow', title: 'Material flow', notes: [...notes, LEGS + ' ' + EST, 'Grey text repeats the surplus bar of the row above. Its pieces and weight are given once.'], cols: cols(now), rows: now, wide: true});
    if (again.length) await addSheet(wb, pics, {name: 'Reusable scrap', title: 'Bars made from reusable scrap', notes: [...notes, 'These pieces are scrap from the Material flow sheet that went back into surplus, so they are not received weight.', LEGS + ' ' + EST], cols: cols(again), rows: again, wide: true});
    if (need.length) await addSheet(wb, pics, {name: 'Still to order', title: 'Still to order new', notes: [...filterNote([['shop drawing', picked('fTo')]]), LEGS + ' ' + EST], rows: need, cols: [{h: 'Bar code', k: 'code', w: 16, b: true}, {h: 'Shop drawing', k: 'drw', w: 24, wrap: true}, {h: 'Shape', k: 'pic', w: 8.5, pic: true}, {h: 'Shape type', k: 'shape', w: 15}, {h: 'Dia', k: 'dia', w: 6}, ...legCols(need.map(r => r.all)), {h: 'Total length', k: 'len', w: 9, f: INT}, {h: 'Pcs', k: 'qty', w: 8, f: INT, sum: true}, {h: 'Weight, kg', k: 'kg', w: 11, f: KG, sum: true}, {h: 'Why surplus cannot be used', k: 'why', w: 60, wrap: true}]});
  }},
  unused: {title: 'Not used yet', async fill(wb, pics) {
    const L = unusedList();
    await addSheet(wb, pics, {name: 'Not used yet', title: 'Surplus bars not used yet', notes: [...filterNote([['diameter', picked('nDia')], ['source', picked('nSrc')], ['minimum straight length', $('nMin').value && mm(+$('nMin').value) + ' mm']]), LEGS], rows: L.map(({s, n, w, len, why}) => ({code: s.code, from: s.from, pic: {shape: s.shape, dims: s.dims}, shape: shapeText(s.shape), dia: s.dia, len: Math.round(s.len), str: s.shape !== 'E' && s.dims.length === 1 ? null : Math.round(len), n, qty: s.qty, kg: w, why, ...legVals(s.dims)})),
      cols: [{h: 'Bar code', k: 'code', w: 18, b: true}, {h: 'Source', k: 'from', w: 17}, {h: 'Shape', k: 'pic', w: 8.5, pic: true}, {h: 'Shape type', k: 'shape', w: 15}, {h: 'Dia', k: 'dia', w: 6}, ...legCols(L.map(x => x.s.dims)), {h: 'Total length', k: 'len', w: 9, f: INT}, {h: 'Longest straight part', k: 'str', w: 10, f: INT}, {h: 'Pcs not used', k: 'n', w: 8, f: INT, sum: true}, {h: 'Pcs received', k: 'qty', w: 9, f: INT, sum: true}, {h: 'Weight not used, kg', k: 'kg', w: 12, f: KG, sum: true}, {h: 'Why it has no use yet', k: 'why', w: 60, wrap: true}]});
  }},
  scrap: {title: 'Scrap', async fill(wb, pics) {
    const L = scrapL;
    await addSheet(wb, pics, {name: 'Scrap', title: 'Scrap', notes: [...filterNote([['show', picked('rShow')], ['diameter', picked('rDia')], ['shape', picked('rShp')], ['minimum straight length', $('rMin').value && mm(+$('rMin').value) + ' mm']]), 'Everything left over from cutting, bars that are planned but not cut yet included. Weight counts the pieces that are not used again.', LEGS], rows: L.map(o => ({good: o.good ? 'Yes' : 'No', code: o.src.code, from: o.src.from, src: Math.round(o.src.len), pic: {shape: o.shape, dims: o.dims, angs: o.w.angs}, shape: shapeText(o.shape), dia: o.dia, len: Math.round(o.len), str: Math.round(straight(o)), n: o.free, qty: o.qty, kg: kg(o.dia, o.len, o.free), uses: o.used.flatMap(p => p.to.map(t => `${mm(t[2])} pcs ${t[0]}, ${t[1]}`)).join('; ') || null, ...legVals(o.dims)})),
      cols: [{h: 'Reusable', k: 'good', w: 10, mid: true}, {h: 'Scrap from', k: 'code', w: 18, b: true}, {h: 'Source', k: 'from', w: 17}, {h: 'Length of that bar', k: 'src', w: 11, f: INT}, {h: 'Shape', k: 'pic', w: 8.5, pic: true}, {h: 'Shape type', k: 'shape', w: 15}, {h: 'Dia', k: 'dia', w: 6}, ...legCols(L.map(o => o.dims)), {h: 'Total length', k: 'len', w: 9, f: INT}, {h: 'Longest straight part', k: 'str', w: 10, f: INT}, {h: 'Pcs left', k: 'n', w: 8, f: INT, sum: true}, {h: 'Pcs from cutting', k: 'qty', w: 9, f: INT, sum: true}, {h: 'Weight, kg', k: 'kg', w: 11, f: KG, sum: true}, {h: 'Used again for', k: 'uses', w: 40, wrap: true}]});
  }}
};
async function makeBook(kind) {
  await lib('vendor/exceljs.min.js', 'ExcelJS'); const wb = new ExcelJS.Workbook(); wb.creator = 'Rebar Management'; wb.created = new Date();
  await BOOKS[kind].fill(wb, {cache: new Map(), ids: new Map()}); return wb.xlsx.writeBuffer();
}
async function exportPage(b) {
  const kind = b.dataset.export, text = b.textContent; b.disabled = true; b.textContent = 'Preparing the file';
  try {
    const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(v => String(v).padStart(2, '0')).join('-'), name = [cloud.project?.name, BOOKS[kind].title, day].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ') + '.xlsx';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await makeBook(kind)], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('The Excel file is in your downloads.');
  } catch (e) { console.error(e); toast('The Excel file could not be made. Reload the page and try again.'); }
  b.disabled = false; b.textContent = text;
}
