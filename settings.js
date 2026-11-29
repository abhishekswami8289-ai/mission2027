/* MISSION 2027 — Stages 6–7: Settings, backup, restore, reset, storage
   Backup file format (JSON):
   { app:'MISSION 2027', format:1, exportedAt:<ISO time>, data:{ settings:[...], tasks:[...], ... } } */

const APP_VERSION = '1.0 (Stage 8)';
const BACKUP_FORMAT = 1;
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const FUTURE_FEATURES = ['AI Personal Tutor', 'AI Mistake Detector', 'CET Mock Test Simulator', 'NDA Mock Test Simulator',
  'Previous Year Question Bank', 'Current Affairs Dashboard', 'SSB Preparation', 'Performance Prediction', 'Smart Study Recommendations'];

async function countRecords() {
  const out = {};
  for (const s of DB.STORES) out[s] = (await DB.getAll(s)).length;
  return out;
}

// Reminder on Home when there is data but no backup in the last 7 days
async function backupBanner() {
  try {
    const last = await DB.getSetting('lastBackup', null);
    const days = last ? daysBetween(todayKey(new Date(last)), todayKey()) : null;
    if (days !== null && days < 7) return '';
    const c = await countRecords();
    const userData = DB.STORES.filter(s => s !== 'settings' && s !== 'habits').reduce((a, s) => a + c[s], 0);
    if (!userData) return '';
    return `<div class="card banner"><span style="font-size:22px">💾</span>
      <p>${last ? `Last backup was ${days} days ago.` : 'You have not made a backup yet.'} Save one to protect your data.</p>
      <button class="btn sm" data-go="settings">Backup</button></div>`;
  } catch { return ''; }
}

views.settings = async () => {
  const c = await countRecords();
  const exams = await getExams();
  const last = await DB.getSetting('lastBackup', null);
  let usage = 'Not available', persisted = null;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      usage = `${(est.usage / 1024 / 1024).toFixed(2)} MB used`;
    }
    if (navigator.storage && navigator.storage.persisted) persisted = await navigator.storage.persisted();
  } catch { /* ignore */ }
  const line = (n, v) => `<div class="set-row"><span>${n}</span><b>${v}</b></div>`;
  const total = DB.STORES.reduce((a, s) => a + c[s], 0);

  return `<div id="setRoot">
    <p class="section-title" style="margin-top:0">Backup & restore</p>
    <div class="card">
      <p class="small">Your data is stored only on this phone, inside Chrome. Make a backup regularly and keep the file safe
        (for example, send it to yourself on Google Drive or email).</p>
      <p style="margin-top:10px;font-size:14px">Last backup: <b>${last ? new Date(last).toLocaleString('en-IN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' }) : 'Never'}</b></p>
      <div class="row">
        <button class="btn" data-export="1" style="flex:1">⬇ Export backup</button>
        <button class="btn ghost" data-import="1" style="flex:1">⬆ Import backup</button>
      </div>
      <input type="file" id="importFile" accept=".json,application/json" style="display:none">
    </div>

    <p class="section-title">Your data</p>
    <div class="card">
      ${line('Planner tasks', c.tasks)}${line('Revision topics', c.revisions)}${line('Lecture chapters', c.lectures)}
      ${line('Syllabus chapters', c.syllabus)}${line('Formulas', c.formulas)}${line('Habits', c.habits)}
      ${line('Habit check-ins', c.habitLogs)}${line('Study time records', c.studyLogs)}
      ${line('Storage', usage)}
      ${line('Protected from automatic clean-up', persisted === null ? 'Unknown' : persisted ? '✅ Yes' : '⚠️ No — install the app (Stage 9) for better protection')}
    </div>

    <p class="section-title">Preferences</p>
    <div class="card">
      <div class="set-row"><span>NDA exam date</span><a href="#" data-edit-exam="nda" style="color:var(--accent2)">${esc(exams.nda.date.slice(0, 10))} ✎</a></div>
      <div class="set-row"><span>MHT CET exam date</span><a href="#" data-edit-exam="cet" style="color:var(--accent2)">${esc(exams.cet.date.slice(0, 10))} ✎</a></div>
      <div class="set-row"><span>Revision gaps</span><a href="#" data-go="revision" style="color:var(--accent2)">${(await getIntervals()).join(', ')} ✎</a></div>
      <div class="set-row"><span>Time zone</span><b>Asia/Kolkata (IST)</b></div>
    </div>

    <p class="section-title">Danger zone</p>
    <div class="card">
      <p class="small">Deletes every task, topic, lecture, chapter, formula and habit record from this phone. This cannot be undone.</p>
      <div class="row"><button class="btn danger" data-reset="1" style="flex:1" ${total ? '' : 'disabled'}>Reset all data</button></div>
    </div>

    <p class="section-title">Coming in future updates</p>
    <div class="card"><p class="small" style="margin-bottom:6px">These are planned and <b>not available yet</b>:</p>
      <ul class="future">${FUTURE_FEATURES.map(f => `<li>${f}</li>`).join('')}</ul></div>
    <p class="small" style="text-align:center;margin:14px 0">MISSION 2027 · version ${APP_VERSION}<br>Discipline. Consistency. Selection.</p>
    <div class="row"><button class="btn ghost" data-go="more" style="flex:1">Back</button></div>
  </div>`;
};

binders.settings = () => {
  const root = document.getElementById('setRoot');
  const file = document.getElementById('importFile');
  root.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.export) return exportBackup();
      if (b.dataset.import) { file.value = ''; return file.click(); }
      if (b.dataset.reset) return resetAll();
    } catch (err) { console.error(err); toast('Error: ' + err.message, true); }
  });
  file.addEventListener('change', () => { if (file.files[0]) importBackup(file.files[0]); });
};

async function exportBackup() {
  const data = {};
  for (const s of DB.STORES) data[s] = await DB.getAll(s);
  const now = new Date();
  data.settings = data.settings.filter(r => r.key !== 'lastBackup');
  const backup = { app: 'MISSION 2027', format: BACKUP_FORMAT, exportedAt: now.toISOString(), data };
  const blob = new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' });
  const name = `mission2027-backup-${todayKey(now)}.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  await DB.setSetting('lastBackup', now.getTime());
  toast(`Backup saved to Downloads: ${name}`);
  rerender();
}

// Checks a backup file thoroughly. Returns { data, counts } or throws an Error with a clear message.
function validateBackup(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('This is not a MISSION 2027 backup file.');
  if (obj.app !== 'MISSION 2027') throw new Error('This file was not created by MISSION 2027.');
  if (typeof obj.format !== 'number' || obj.format > BACKUP_FORMAT) throw new Error('This backup is from a newer version of the app. Update the app first.');
  if (!obj.data || typeof obj.data !== 'object') throw new Error('The backup file is damaged (no data section).');
  const data = {}, counts = {};
  for (const s of DB.STORES) {
    const list = obj.data[s] ?? [];
    if (!Array.isArray(list)) throw new Error(`The backup file is damaged ("${s}" is not a list).`);
    const key = DB.keyOf(s), seen = new Set();
    list.forEach((r, i) => {
      if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error(`Damaged record #${i + 1} in "${s}".`);
      if (typeof r[key] !== 'string' || !r[key]) throw new Error(`Record #${i + 1} in "${s}" has no valid ${key}.`);
      if (seen.has(r[key])) throw new Error(`Duplicate record "${r[key]}" in "${s}".`);
      seen.add(r[key]);
    });
    // Basic shape checks for the main data
    if (s === 'tasks' && list.some(t => !/^\d{4}-\d{2}-\d{2}$/.test(t.date || ''))) throw new Error('A planner task has an invalid date.');
    if (s === 'revisions' && list.some(r => !Array.isArray(r.schedule))) throw new Error('A revision topic is missing its schedule.');
    if (s === 'habitLogs' && list.some(h => !/^\d{4}-\d{2}-\d{2}$/.test(h.date || ''))) throw new Error('A habit check-in has an invalid date.');
    data[s] = list;
    counts[s] = list.length;
  }
  return { data, counts };
}

async function importBackup(file) {
  if (file.size > MAX_BACKUP_BYTES) return toast('This file is too large to be a MISSION 2027 backup.', true);
  let parsed;
  try {
    parsed = validateBackup(JSON.parse(await file.text()));
  } catch (err) {
    return ask({ title: 'Cannot import this file', message: err instanceof SyntaxError ? 'The file is not valid JSON. Choose a backup exported from this app.' : err.message,
      okText: 'OK', cancelText: 'Close' });
  }
  let when = '';
  try { when = new Date(JSON.parse(await file.text()).exportedAt).toLocaleString('en-IN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' }); } catch { /* ignore */ }
  const c = parsed.counts;
  const ok = await ask({ title: 'Replace all data with this backup?',
    message: `Backup from ${when || 'unknown date'}: ${c.tasks} tasks, ${c.revisions} revision topics, ${c.lectures} lecture chapters, ` +
      `${c.syllabus} syllabus chapters, ${c.formulas} formulas, ${c.habitLogs} habit check-ins. ` +
      'Everything currently in the app will be replaced. Export a backup first if you want to keep it.',
    okText: 'Replace data', danger: true });
  if (!ok) return;
  try {
    await DB.replaceAll(parsed.data);
    await DB.setSetting('lastBackup', Date.now());
    toast('Backup restored successfully ✅');
    go('home');
  } catch (err) {
    console.error(err);
    ask({ title: 'Restore failed', message: err.message + ' Your previous data was kept.', okText: 'OK', cancelText: 'Close' });
  }
}

async function resetAll() {
  const r = await dialogForm({ title: 'Reset all data?',
    message: 'This permanently deletes everything in MISSION 2027 on this phone. Type RESET to confirm.',
    fields: [{ id: 'c', label: 'Type RESET', placeholder: 'RESET' }],
    buttons: [{ label: 'Delete everything', value: 'go', cls: 'danger' }],
    validate: v => v.c === 'RESET' ? '' : 'Type RESET in capital letters to confirm.' });
  if (!r) return;
  await DB.replaceAll({});
  habitDate = null; plannerDate = null; reportEnd = null;
  toast('All data deleted. Fresh start 🚀');
  go('home');
}
