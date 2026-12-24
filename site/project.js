// Sign-in screens and the Project page (details, team, backup, account).
const home = () => location.origin + location.pathname;
const mailIn = v => `<label>Email<input id="gE" type="email" autocomplete="username" required value="${esc(v || '')}"></label>`;
const passIn = (l, c, id = 'gP') => `<label>${l}<input id="${id}" type="password" autocomplete="${c}" minlength="8" required></label>`;

function gate(kind, info) {
  const mail = $('gE')?.value || ''; $('gate').hidden = false; $('main').hidden = $('nav').hidden = true; if ($('dlg').open) $('dlg').close();
  const G = {
    loading: ['Opening your project', '<p>This takes a moment.</p>'],
    setup: ['Not connected to a database yet', '<p>Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Vercel under Settings, Environment Variables, then deploy again.</p>'],
    failed: ['The project could not be opened', `<p>${esc(info?.message || 'Check your connection and try again.')}</p><p class="acts"><button type="button" data-go="retry" class="pri">Try again</button><button type="button" data-go="out">Sign out</button></p>`],
    signin: ['Sign in', mailIn(mail) + passIn('Password', 'current-password') + `<button class="pri">Sign in</button><p class="alt"><button type="button" class="lnk" data-go="signup">Create an account</button><button type="button" class="lnk" data-go="forgot">Forgot password</button></p>`],
    signup: ['Create an account', '<p>If a colleague invited you, open their invite link first and use the email address they invited.</p>' + mailIn(mail) + passIn('Password, at least 8 characters', 'new-password') + `<button class="pri">Create account</button><p class="alt"><button type="button" class="lnk" data-go="signin">I already have an account</button></p>`],
    forgot: ['Reset your password', '<p>You will get an email with a link to choose a new one.</p>' + mailIn(mail) + `<button class="pri">Send the link</button><p class="alt"><button type="button" class="lnk" data-go="signin">Back to sign in</button></p>`],
    newpass: ['Choose a new password', passIn('New password, at least 8 characters', 'new-password') + '<button class="pri">Save password</button>'],
    sent: ['Check your email', `<p>${esc(info)}</p><p class="alt"><button type="button" class="lnk" data-go="signin">Back to sign in</button></p>`],
    first: ['Create your first project', '<p>A project holds one site or area: its surplus, future plan, shop drawings and team. If you expected to see a shared project, ask its owner for an invite link.</p><label>Project name<input id="gN" required maxlength="120"></label><label>Description<input id="gD" maxlength="160" placeholder="e.g. Basement"></label><button class="pri">Create project</button><p class="alt"><button type="button" class="lnk" data-go="out">Sign out</button></p>'],
  }[kind];
  $('gate').innerHTML = `<form id="gF" class="gate"><h1>${G[0]}</h1>${G[1]}<p id="gM" class="warn" role="alert"></p></form>`;
  $('gF').onsubmit = async e => {
    e.preventDefault(); const b = $('gF').querySelector('.pri'); b.disabled = true; $('gM').textContent = '';
    try { await gateDo[kind](); } catch (x) { console.error(x); if ($('gM')) $('gM').textContent = plain(x); } b.disabled = false;
  };
  $('gF').querySelectorAll('[data-go]').forEach(b => b.onclick = () => b.dataset.go === 'out' ? db.auth.signOut() : b.dataset.go === 'retry' ? cloud.enter() : gate(b.dataset.go));
  $('gF').querySelector('input')?.focus();
}
const ok = r => { if (r.error) throw r.error; return r.data; };
const plain = e => ({invalid_credentials: 'The email or password is not correct.', email_not_confirmed: 'Open the link in the confirmation email first, then sign in.', user_already_exists: 'This email already has an account. Sign in instead.', weak_password: 'Choose a longer or less common password.', same_password: 'Choose a password that differs from the old one.', over_email_send_rate_limit: 'Too many emails were sent. Wait a few minutes and try again.', signup_disabled: 'New accounts are switched off. Ask the project owner.'})[e.code] || (/fetch|network/i.test(e.message) ? 'No connection. Check your internet and try again.' : e.message);
const gateDo = {
  async signin() { ok(await db.auth.signInWithPassword({email: $('gE').value.trim(), password: $('gP').value})); },
  async signup() { const m = $('gE').value.trim(), d = ok(await db.auth.signUp({email: m, password: $('gP').value, options: {emailRedirectTo: home()}})); if (!d.session) gate('sent', `We sent a confirmation link to ${m}. Open it to finish creating your account.`); },
  async forgot() { const m = $('gE').value.trim(); ok(await db.auth.resetPasswordForEmail(m, {redirectTo: home()})); gate('sent', `If ${m} has an account, a link to choose a new password is on its way.`); },
  async newpass() { ok(await db.auth.updateUser({password: $('gP').value})); cloud.recover = false; await cloud.enter(); toast('Password changed.'); },
  async first() { await newProject($('gN').value, $('gD').value); },
};
async function newProject(name, sub) { const id = ok(await db.rpc('rebar_create_project', {p_name: name, p_subtitle: sub})); await cloud.list(); await cloud.open(id); location.hash = 'project'; }

function projectPage() {
  const p = cloud.project, own = p.members.some(m => m.user_id === cloud.user.id && m.role === 'owner'), others = cloud.projects.filter(x => x.id !== p.id);
  $('v-project').innerHTML = `<div class="head"><h1>Project</h1></div>
  <div class="two"><div><h2>Details</h2><form id="pjF" class="stack"><label>Project name<input id="pjN" required maxlength="120" value="${esc(p.name)}"></label><label>Description<input id="pjD" maxlength="160" value="${esc(p.subtitle)}"></label><button class="pri">Save details</button></form>
    <h2>Other projects</h2>${others.map(x => `<p class="line"><span>${esc([x.name, x.subtitle].filter(Boolean).join(', '))}</span><button class="sm" data-openp="${x.id}">Open</button></p>`).join('') || '<p class="ok">You have no other projects.</p>'}<p><button id="pjNew">Create another project</button></p></div>
  <div><h2>Team</h2><div id="team"><p class="ok">Loading</p></div>${own ? '<form id="inv" class="stack"><label>Invite by email<input id="invE" type="email" required></label><button class="pri">Create invite</button></form><p class="note">No email is sent. Copy the invite link and send it to them yourself. It works once, and only for that email address.</p>' : '<p class="note">Only the project owner can add or remove people.</p>'}</div></div>
  <div class="two"><div><h2>Backup</h2><p>The backup file holds the surplus, plan, shapes and drawing list. It does not hold the attached drawing files.</p><p class="acts"><button id="bkS">Download backup</button><button id="bkL">Load a backup file</button><button id="empty">Clear all bars and drawings</button><button id="undo3"${past.length ? '' : ' disabled'}>Undo</button></p><input type="file" id="bkF" accept=".json,application/json" hidden></div>
  <div><h2>Account</h2><p>Signed in as ${esc(cloud.user.email)}</p><p><button id="out">Sign out</button></p></div></div>`;
  $('pjF').onsubmit = async e => { e.preventDefault(); const {error} = await db.from('rebar_projects').update({name: $('pjN').value.trim(), subtitle: $('pjD').value.trim()}).eq('id', p.id); if (error) return toast(plain(error)); await cloud.list(); cloud.say(); toast('Project details saved.'); };
  document.querySelectorAll('[data-openp]').forEach(b => b.onclick = () => cloud.open(b.dataset.openp).then(() => location.hash = 'flow').catch(e => toast(plain(e))));
  $('pjNew').onclick = () => ask('<h2>Create another project</h2><div class="f"><label class="wide">Project name<input id="npN" required maxlength="120"></label><label class="wide">Description<input id="npD" maxlength="160"></label></div><div class="acts"><button value="no" formnovalidate>Cancel</button><button value="yes" class="pri">Create project</button></div>', () => { newProject($('npN').value, $('npD').value).catch(e => toast(plain(e))); });
  if (own) $('inv').onsubmit = async e => { e.preventDefault(); const m = $('invE').value.trim().toLowerCase(); if (p.members.some(x => x.email === m)) return toast('They are already in this project.'); const {error} = await db.from('rebar_invites').insert({project_id: p.id, email: m}); if (error) return toast(error.code === '23505' ? 'They are already invited.' : plain(error)); $('invE').value = ''; toast(`Invite for ${m} is ready. Copy its link and send it to them.`); team(p, own); };
  $('bkS').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({rebar: 1, state: S})], {type: 'application/json'})); a.download = `${p.name.replace(/[^\w -]/g, '')} backup ${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $('bkL').onclick = () => $('bkF').click(); $('bkF').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
  $('empty').onclick = clearAll; $('undo3').onclick = () => $('undo').onclick(); $('out').onclick = async () => { if (await cloud.settle()) db.auth.signOut({scope: 'local'}); else toast('Your last change is not saved yet. Check your connection first.'); };
  team(p, own);
}
async function team(p, own) {
  await cloud.list().catch(() => {}); const {data} = await db.from('rebar_invites').select('email,token').eq('project_id', p.id).order('email'); if (!$('team') || cloud.project?.id !== p.id) return;
  $('team').innerHTML = cloud.project.members.map(m => `<p class="line"><span>${esc(m.email)}<br><span class="ok">${m.role === 'owner' ? 'Owner' : 'Can edit'}</span></span>${own && m.role !== 'owner' ? `<button class="sm" data-kick="${m.user_id}">Remove</button>` : ''}</p>`).join('') + (data || []).map(i => `<p class="line"><span>${esc(i.email)}<br><span class="ok">Invited, not joined yet</span></span><span class="acts"><button class="sm" data-link="${i.token}">Copy invite link</button><button class="sm" data-uninv="${esc(i.email)}">Cancel invite</button></span></p>`).join('');
  $('team').querySelectorAll('[data-link]').forEach(b => b.onclick = async () => { const l = `${home()}?join=${b.dataset.link}`; try { await navigator.clipboard.writeText(l); toast('Invite link copied.'); } catch { ask(`<h2>Invite link</h2><div class="f"><label class="wide">Copy this link<input readonly value="${esc(l)}"></label></div><div class="acts"><button value="no">Close</button></div>`); $('dlgF').querySelector('input').select(); } });
  const go = (sel, table, col, say) => $('team').querySelectorAll(sel).forEach(b => b.onclick = async () => { const {error} = await db.from(table).delete().eq('project_id', p.id).eq(col, b.dataset[sel.slice(6, -1)]); toast(error ? plain(error) : say); team(p, own); });
  go('[data-kick]', 'rebar_members', 'user_id', 'Removed from the project.'); go('[data-uninv]', 'rebar_invites', 'email', 'Invite cancelled.');
}
async function restore(f) {
  let s; try { s = JSON.parse(await f.text()).state; if (!s || !LISTS.every(k => Array.isArray(s[k]) && s[k].every(x => /^[\w-]+$/.test(x.id)) && new Set(s[k].map(x => x.id)).size === s[k].length)) throw 0; } catch { return toast('This is not a backup file from this website.'); }
  ask(`<h2>Load this backup?</h2><p>It has ${mm(s.stock.length)} surplus rows, ${mm(s.needs.length + s.plan.length)} plan rows and ${mm(s.drawings.length)} shop drawings. It replaces what this project holds now, for everyone in it. You can undo this until you close the page.</p><div class="acts"><button value="no" formnovalidate>Cancel</button><button value="yes" class="pri">Load backup</button></div>`, () => { const own = new Set(S.drawings.filter(d => d.file).map(d => d.id + d.file)); change(() => { S = {...blank(), ...s}; S.drawings.forEach(d => { if (d.file && !own.has(d.id + d.file)) d.file = ''; }); syncShapes(); tidyReturns(); keepAll(); }); location.hash = 'flow'; render(); toast('Backup loaded.'); });
}
