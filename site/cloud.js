// Supabase: sign-in, loading and saving a project, and shop drawing files.
// The pages work on S in memory. Each change is compared with what the database last had, and only the difference is sent.
const configured = !!(window.CONFIG?.url && window.CONFIG?.key);
const db = configured ? supabase.createClient(CONFIG.url, CONFIG.key) : null;

const cloud = {
  ready: false, user: null, project: null, projects: [],
  base: null, version: 0, dirty: false, busy: false, timer: 0, wait: 0, failed: false,

  // ---------- opening ----------
  async start() {
    addEventListener('beforeunload', e => { if (this.dirty || this.busy) e.preventDefault(); });
    document.addEventListener('visibilitychange', () => document.hidden || this.refresh());
    addEventListener('online', () => { this.wait = 0; this.dirty ? this.flush() : this.refresh(); });
    setInterval(() => document.hidden || this.refresh(), 20000);
    const link = new URLSearchParams(location.search).get('join'); if (link) { localStorage.setItem('rebar-join', link); history.replaceState(null, '', location.pathname + location.hash); }
    if (!db) return gate('setup');
    let first = true;
    db.auth.onAuthStateChange((event, session) => setTimeout(() => { // supabase-js must not be called inside this callback
      const id = session?.user.id;
      if (event === 'PASSWORD_RECOVERY') { this.user = session.user; this.recover = true; return gate('newpass'); }
      if (this.recover) return;
      if (!id) { if (this.user || first) { first = false; this.close(); this.user = null; gate('signin'); } return; }
      first = false; if (this.user?.id === id) return; this.user = session.user; this.enter();
    }));
  },
  close() { clearTimeout(this.timer); this.ready = false; this.project = null; this.base = null; this.dirty = false; this.failed = false; S = blank(); syncShapes(); past.length = 0; files.clear(); this.say(); },
  async enter() {
    gate('loading');
    try {
      const link = localStorage.getItem('rebar-join'); let joined = null;
      if (link) { const a = await db.rpc('rebar_accept_invite', {p_token: link}); if (a.error && a.error.code !== '22P02') throw a.error; joined = a.data; localStorage.removeItem('rebar-join'); toast(joined ? 'You joined the project.' : 'This invite link was already used, or it is for another email address.', 9000); }
      await this.list(); if (this.recover) return; const last = joined || localStorage.getItem('rebar-project');
      const p = this.projects.find(p => p.id === last) || this.projects[0]; p ? await this.open(p.id) : gate('first');
    } catch (e) { console.error(e); gate('failed', e); }
  },
  async list() {
    const {data, error} = await db.from('rebar_projects').select('id,name,subtitle,members:rebar_members(user_id,email,role)').order('created_at'); if (error) throw error;
    this.projects = data; if (this.project) this.project = data.find(p => p.id === this.project.id) || this.project;
  },
  async open(id) {
    if (this.project && !(await this.settle())) throw Error('Your last change is not saved yet. Check your connection first.');
    const got = await this.fetch(id); if (this.recover) return; this.close(); this.project = this.projects.find(p => p.id === id); localStorage.setItem('rebar-project', id);
    this.take(got); this.ready = true; cur = selD = null; open.clear(); $('gate').hidden = true; $('main').hidden = $('nav').hidden = false; this.say(); render();
    // Older projects: reusable scrap is now the user's choice, scrap is left in one piece, and a bar keeps a hook that can be used.
    if (oldPlan() || S.plan.some(p => !rets(p).some(id => usedBars(id)) && keepHooks({...p, ret: undefined}))) { let n = 0, r = 0; change(() => { r = tidyReturns(); n = keepAll(); }); render(); if (r) toast(`You now decide which scrap is reusable. ${mm(r)} pieces that went back to surplus by themselves are on the Scrap page.`, 12000); else if (n) toast(`${mm(n)} surplus ${n === 1 ? 'bar now keeps its' : 'bars now keep their'} existing hook, so there is less to bend. Undo is on the Material flow page.`, 12000); }
  },
  async fetch(id) { const {data, error} = await db.rpc('rebar_load_project', {p_id: id}); if (error) throw error; if (!data) throw Error('You no longer have access to this project.'); return data; },
  // Make a loaded project the current state.
  take(got) {
    S = {...blank(), ...got.settings}; const base = {};
    for (const k of LISTS) { S[k] = got[k].map(r => r[1]); base[k] = new Map(got[k].map(([pos, x]) => [x.id, {pos, json: JSON.stringify(x)}])); }
    this.version = got.version; syncShapes(); this.base = {lists: base, settings: JSON.stringify(this.settings())}; past.length = 0; files.clear();
  },
  settings() { const s = {...S}; for (const k of LISTS) delete s[k]; return s; },

  // ---------- saving ----------
  diff() {
    const next = {lists: {}, settings: JSON.stringify(this.settings())}, out = {}; let any = next.settings !== this.base.settings;
    for (const k of LISTS) {
      const was = this.base.lists[k], now = new Map(), put = []; let last = 0;
      for (const x of S[k]) { const o = was.get(x.id), json = JSON.stringify(x), pos = o && o.pos > last ? o.pos : last + 1; last = pos; now.set(x.id, {pos, json}); if (!o || o.pos !== pos || o.json !== json) put.push([pos, x]); }
      const del = [...was.keys()].filter(id => !now.has(id)); next.lists[k] = now; if (put.length || del.length) { out[k] = {put, del}; any = true; }
    }
    return any ? {next, out} : null;
  },
  queue() { if (!this.ready) return; this.dirty = true; this.say(); clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 400); },
  async flush() {
    clearTimeout(this.timer); if (this.busy || !this.dirty || !this.ready) return; const d = this.diff(), pid = this.project.id; this.dirty = false; if (!d) return this.say();
    this.busy = true; this.say(); let error, data;
    try { ({data, error} = await db.rpc('rebar_save_project', {p_id: pid, p_version: this.version, p_settings: JSON.parse(d.next.settings), p_changes: d.out})); } catch (e) { error = e; }
    if (this.project?.id !== pid) { this.busy = false; return; }
    if (!error) { this.base = d.next; this.version = data; this.failed = false; this.wait = 0; }
    else if (error.code === 'PT409') await this.conflict();
    else { console.error(error); this.dirty = true; this.failed = true; this.wait = Math.min((this.wait || 2000) * 2, 60000); }
    this.busy = false; this.say(); if (this.dirty) this.timer = setTimeout(() => this.flush(), this.failed ? this.wait : 100);
  },
  // Somebody saved first. When the database already holds my state (an answer got lost on the way), nothing is wrong.
  async conflict() {
    try {
      const mine = canon({...S}), got = await this.fetch(this.project.id); this.dirty = false; this.take(got); this.failed = false; this.wait = 0;
      if (canon({...S}) !== mine) { if ($('dlg').open) $('dlg').close(); render(); toast('Someone else saved a change at the same moment. The page now shows their version. Please repeat your last change.', 12000); }
    } catch (e) { console.error(e); this.dirty = true; this.failed = true; this.wait = 5000; }
  },
  async settle() { for (let i = 0; i < 40 && (this.dirty || this.busy); i++) { if (!this.busy) await this.flush(); if (this.failed) return false; await new Promise(r => setTimeout(r, 100)); } return !this.dirty && !this.busy; },
  // Pick up what the rest of the team saved.
  async refresh() {
    if (!this.ready || this.dirty || this.busy || $('dlg').open || document.activeElement?.matches('input:not([type=checkbox]),select') || st.busy) return; const id = this.project.id;
    const {data, error} = await db.from('rebar_projects').select('version').eq('id', id).maybeSingle(); if (error || this.project?.id !== id) return;
    if (!data) { this.close(); return this.enter(); }
    if (data.version === this.version) return;
    try { const got = await this.fetch(id); if (this.dirty || this.busy || this.project?.id !== id || $('dlg').open) return; this.take(got); render(); toast('Updated with changes from your team.'); } catch (e) { console.error(e); }
  },
  say() {
    const p = this.project; $('pName').textContent = p ? [p.name, p.subtitle].filter(Boolean).join(', ') : '';
    $('sync').textContent = !this.ready ? '' : this.failed ? 'Not saved yet, trying again' : this.dirty || this.busy ? 'Saving' : 'All changes saved'; $('sync').className = this.failed ? 'bad' : '';
  },

  // ---------- shop drawing files ----------
  async upload(id, f) {
    if (f.size > 50 * 1048576) throw Error('This file is larger than 50 MB. Export a smaller PDF and try again.');
    const type = f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : ''), {error} = await db.storage.from('rebar-drawings').upload(`${this.project.id}/${id}`, f, {upsert: true, contentType: type, cacheControl: '0'});
    if (error) { console.error(error); throw Error('The file could not be uploaded. ' + (/mime/i.test(error.message) ? 'Use a PDF, PNG, JPG, WebP or GIF.' : 'Check your connection and try again.')); }
  },
  async download(id) { const {data, error} = await db.storage.from('rebar-drawings').download(`${this.project.id}/${id}`); if (error) console.error(error); return data; },
};
// JSON with sorted keys: the database does not keep the order of keys.
function canon(v) { return JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(i => [i, x[i]])) : x); }
