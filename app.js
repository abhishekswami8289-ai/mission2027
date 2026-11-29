/* MISSION 2027 — core: navigation, theme, dashboard, countdown, dialogs (Stage 2) */

// ---------- Date helpers (Asia/Kolkata) ----------
const TZ = 'Asia/Kolkata';
function todayKey(d = new Date()) {
  // YYYY-MM-DD in IST
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function addDays(key, n) {
  const d = new Date(key + 'T12:00:00+05:30');
  d.setDate(d.getDate() + n);
  return todayKey(d);
}
function prettyDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- Toast ----------
function toast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = 'toast'), 2600);
}

// ---------- Exam dates ----------
// These are ESTIMATES until the official notification. Edit them in the app.
const DEFAULT_EXAMS = {
  nda: { name: 'NDA 1 2027', date: '2027-04-11T10:00', official: false },
  cet: { name: 'MHT CET 2027', date: '2027-04-20T09:00', official: false }
};
async function getExams() {
  return {
    nda: await DB.getSetting('exam_nda', DEFAULT_EXAMS.nda),
    cet: await DB.getSetting('exam_cet', DEFAULT_EXAMS.cet)
  };
}
function examTime(exam) {
  const t = new Date(String(exam.date || '').slice(0, 16) + ':00+05:30').getTime();
  return Number.isNaN(t) ? Date.now() : t;
}

function countdownParts(exam) {
  let ms = Math.max(0, examTime(exam) - Date.now());
  const days = Math.floor(ms / 864e5); ms -= days * 864e5;
  const hours = Math.floor(ms / 36e5); ms -= hours * 36e5;
  const mins = Math.floor(ms / 6e4);
  return { days, hours, mins, passed: examTime(exam) <= Date.now() };
}

function countdownCard(key, exam) {
  const p = countdownParts(exam);
  return `
  <div class="card countdown">
    <div class="cd-head">
      <h2>${esc(exam.name)}</h2>
      <span class="badge ${exam.official ? 'official' : 'estimated'}">${exam.official ? 'OFFICIAL' : 'ESTIMATED'}</span>
    </div>
    <div class="cd-units" id="cd-${key}">
      <div class="cd-unit"><b>${p.days}</b><small>Days</small></div>
      <div class="cd-unit"><b>${p.hours}</b><small>Hours</small></div>
      <div class="cd-unit"><b>${p.mins}</b><small>Min</small></div>
    </div>
    ${p.passed ? `<p class="small" style="margin-top:8px;color:var(--warn)">This exam date has passed. Update it if needed.</p>` : ''}
    <p class="small" style="margin-top:8px">Exam: ${new Date(examTime(exam)).toLocaleString('en-IN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' })}
      · <a href="#" data-edit-exam="${key}" style="color:var(--accent2)">Edit date</a></p>
  </div>`;
}

function ring(pct) {
  const r = 30, c = 2 * Math.PI * r, off = c * (1 - pct / 100);
  return `<svg class="ring" viewBox="0 0 72 72">
    <circle cx="36" cy="36" r="${r}" fill="none" stroke="#152235" stroke-width="7"/>
    <circle cx="36" cy="36" r="${r}" fill="none" stroke="url(#g)" stroke-width="7" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 36 36)" style="transition:stroke-dashoffset .8s"/>
    <defs><linearGradient id="g"><stop offset="0" stop-color="#27D5BD"/><stop offset="1" stop-color="#44B9E8"/></linearGradient></defs>
    <text x="36" y="41" text-anchor="middle" fill="#F3F7FF" font-size="15" font-weight="700">${Math.round(pct)}%</text>
  </svg>`;
}

// ---------- Dashboard stats (computed only from real saved data) ----------
async function computeStats() {
  const today = todayKey();
  const [tasks, revisions, lectures, syllabus, habitLogs, studyLogs] = await Promise.all(
    ['tasks', 'revisions', 'lectures', 'syllabus', 'habitLogs', 'studyLogs'].map(s => DB.getAll(s)));

  const todayTasks = tasks.filter(t => t.date === today && !t.carriedTo);
  const plannedMin = todayTasks.reduce((a, t) => a + (Number(t.plannedMin) || 0), 0);
  const doneTasks = todayTasks.filter(t => t.done).length;

  const minutesOn = key =>
    studyLogs.filter(l => l.date === key).reduce((a, l) => a + (Number(l.minutes) || 0), 0) +
    tasks.filter(t => t.date === key).reduce((a, t) => a + (Number(t.actualMin) || 0), 0);
  const actualMin = minutesOn(today);

  const backlog = lectures.reduce((a, l) => a + Math.max(0, (Number(l.total) || 0) - (Number(l.completed) || 0)), 0);

  const sylDone = syllabus.filter(c => c.status === 'completed').length;
  const sylPct = syllabus.length ? (sylDone / syllabus.length) * 100 : null;

  const revDue = revisions.reduce((a, r) =>
    a + (r.schedule || []).filter(s => !s.done && s.date <= today).length, 0);

  // Streak: consecutive days (ending today or yesterday) with any study minutes or completed task
  const activeDay = key => minutesOn(key) > 0 || tasks.some(t => t.date === key && t.done) ||
    habitLogs.some(h => h.date === key && h.done);
  let streak = 0, k = activeDay(today) ? today : addDays(today, -1);
  while (activeDay(k)) { streak++; k = addDays(k, -1); }

  const week = [];
  for (let i = 6; i >= 0; i--) {
    const key = addDays(today, -i);
    const d = new Date(key + 'T12:00:00+05:30');
    week.push({ label: d.toLocaleDateString('en-IN', { weekday: 'narrow', timeZone: TZ }), min: minutesOn(key) });
  }

  return { todayTasks: todayTasks.length, doneTasks, plannedMin, actualMin, backlog, lecturesTracked: lectures.length,
    sylPct, sylTotal: syllabus.length, revDue, streak, week };
}

const hm = m => `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;

// ---------- Views ----------
const views = {
  async home() {
    const exams = await getExams();
    const s = await computeStats();
    const taskPct = s.todayTasks ? (s.doneTasks / s.todayTasks) * 100 : 0;
    const studyPct = s.plannedMin ? Math.min(100, (s.actualMin / s.plannedMin) * 100) : 0;
    const maxWeek = Math.max(...s.week.map(w => w.min), 1);
    const weekTotal = s.week.reduce((a, w) => a + w.min, 0);

    return `
      ${await backupBanner()}
      ${countdownCard('nda', exams.nda)}
      ${countdownCard('cet', exams.cet)}

      <p class="section-title">Today</p>
      <div class="card ring-row">
        ${ring(taskPct)}
        <div style="flex:1">
          <h3>Daily task completion</h3>
          ${s.todayTasks ? `<div class="big">${s.doneTasks}/${s.todayTasks}</div><p class="small">tasks done</p>`
                         : `<p class="empty">No tasks planned for today yet.</p>
                            <button class="btn ghost sm" data-go="planner" style="margin-top:8px">Open planner</button>`}
        </div>
      </div>

      <div class="grid2">
        <div class="card"><h3>Study target</h3>
          ${s.plannedMin ? `<div class="big">${hm(s.plannedMin)}</div>` : `<p class="empty">Not set</p>`}</div>
        <div class="card"><h3>Focused hours</h3>
          <div class="big">${hm(s.actualMin)}</div>
          ${s.plannedMin ? `<div class="bar"><i style="width:${studyPct}%"></i></div>` : ''}</div>
        <div class="card"><h3>Revision due</h3>
          <div class="big">${s.revDue}</div><p class="small">topics today/overdue</p></div>
        <div class="card"><h3>Study streak</h3>
          <div class="big">${s.streak}🔥</div><p class="small">day${s.streak === 1 ? '' : 's'}</p></div>
      </div>

      <p class="section-title">Progress</p>
      <div class="card"><h3>Lecture backlog</h3>
        ${s.lecturesTracked ? `<div class="big">${s.backlog}</div><p class="small">pending lectures</p>`
                            : `<p class="empty">No lectures tracked yet. Add them in More → Lecture Tracker.</p>`}</div>
      <div class="card"><h3>Syllabus completion</h3>
        ${s.sylPct === null ? `<p class="empty">No chapters added yet. Add them in More → Syllabus Tracker.</p>`
          : `<div class="big">${s.sylPct.toFixed(1)}%</div><div class="bar"><i style="width:${s.sylPct}%"></i></div>`}</div>

      <div class="card"><h3>Weekly performance · ${hm(weekTotal)}</h3>
        ${weekTotal ? `<div class="week">${s.week.map(w =>
            `<div><i style="height:${(w.min / maxWeek) * 70}px"></i>${w.label}</div>`).join('')}</div>`
          : `<p class="empty">No study time recorded in the last 7 days.</p>`}
      </div>`;
  },


  more() {
    const items = [
      ['lectures', '🎬', 'Lecture Tracker'], ['syllabus', '📚', 'Syllabus Tracker'],
      ['formulas', '∑', 'Formula Vault'], ['habits', '✅', 'Consistency Tracker'],
      ['analytics', '📊', 'Analytics'], ['settings', '⚙️', 'Settings']];
    return `<p class="section-title">More</p><div class="menu-grid">
      ${items.map(([r, ic, n]) => `<button class="menu-item" data-go="${r}"><span class="ic">${ic}</span>${n}</button>`).join('')}
    </div>`;
  },

  async editExam(key) {
    const ex = (await getExams())[key];
    return `<p class="section-title">Edit exam date</p>
      <div class="card">
        <h3>${esc(ex.name)}</h3>
        <form id="examForm">
          <label>Exam date & time (IST)</label>
          <input type="datetime-local" id="exDate" value="${esc(ex.date)}" required>
          <label>Date status</label>
          <select id="exOfficial">
            <option value="0" ${!ex.official ? 'selected' : ''}>Estimated</option>
            <option value="1" ${ex.official ? 'selected' : ''}>Officially confirmed</option>
          </select>
          <p class="small" style="margin-top:8px">Choose "Officially confirmed" only after checking the official notice (UPSC for NDA, State CET Cell for MHT CET).</p>
          <div class="row">
            <button type="submit" class="btn">Save</button>
            <button type="button" class="btn ghost" data-go="home">Cancel</button>
          </div>
        </form>
      </div>`;
  }
};

function comingSoon(ic, name, stage, back) {
  return `<div class="card coming"><div class="ic">${ic}</div>
    <h2>${name}</h2><p class="small" style="margin-top:6px">This module will be built in Stage ${stage}.</p>
    ${back ? `<div class="row" style="justify-content:center"><button class="btn ghost" data-go="more">Back</button></div>` : ''}</div>`;
}

// ---------- Dialog (confirm / ask for a value) ----------
let openModal = null; // closes the dialog that is open (used by the phone's Back button)
// Returns true (confirm), the typed value (input), or null if cancelled.
function ask({ title, message = '', input = null, okText = 'OK', cancelText = 'Cancel', danger = false }) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>
      ${message ? `<p class="small" style="margin-top:6px">${esc(message)}</p>` : ''}
      ${input ? `<input id="askInput" type="${input.type || 'text'}" value="${esc(input.value ?? '')}"
         ${input.min != null ? `min="${input.min}"` : ''} ${input.max != null ? `max="${input.max}"` : ''}
         inputmode="${input.type === 'number' ? 'numeric' : 'text'}" style="margin-top:12px">` : ''}
      <div class="row" style="justify-content:flex-end">
        <button class="btn ghost" data-a="0">${esc(cancelText)}</button>
        <button class="btn ${danger ? 'danger' : ''}" data-a="1">${esc(okText)}</button>
      </div></div>`;
    document.body.appendChild(wrap);
    const inp = wrap.querySelector('#askInput');
    if (inp) setTimeout(() => { inp.focus(); inp.select(); }, 60);
    const close = v => { wrap.remove(); openModal = null; resolve(v); };
    openModal = () => close(null);
    wrap.addEventListener('click', e => {
      if (e.target === wrap) return close(null);
      const b = e.target.closest('[data-a]');
      if (!b) return;
      close(b.dataset.a === '1' ? (inp ? inp.value : true) : null);
    });
    if (inp) inp.addEventListener('keydown', e => { if (e.key === 'Enter') close(inp.value); });
  });
}

// Dialog with several inputs and/or several choice buttons.
// fields: [{id,label,type,value,min,max,placeholder}]  buttons: [{label,value,cls}]
// validate(values) may return an error message. Resolves {action, values} or null if cancelled.
function dialogForm({ title, message = '', fields = [], buttons = [{ label: 'Save', value: 'ok' }], cancelText = 'Cancel', validate = null }) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>
      ${message ? `<p class="small" style="margin-top:6px">${esc(message)}</p>` : ''}
      ${fields.map(f => `<label for="df_${f.id}">${esc(f.label)}</label>
        <input id="df_${f.id}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" placeholder="${esc(f.placeholder || '')}"
          ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} ${f.type === 'number' ? 'inputmode="numeric"' : ''}>`).join('')}
      <p class="form-error" id="dfError"></p>
      <div class="dlg-btns">
        ${buttons.map(b => `<button class="btn ${b.cls || ''}" data-v="${esc(b.value)}">${esc(b.label)}</button>`).join('')}
        <button class="btn ghost" data-v="">${esc(cancelText)}</button>
      </div></div>`;
    document.body.appendChild(wrap);
    const close = v => { wrap.remove(); openModal = null; resolve(v); };
    openModal = () => close(null);
    wrap.addEventListener('click', e => {
      if (e.target === wrap) return close(null);
      const b = e.target.closest('[data-v]');
      if (!b) return;
      if (!b.dataset.v) return close(null);
      const values = {};
      fields.forEach(f => {
        const raw = wrap.querySelector('#df_' + f.id).value.trim();
        values[f.id] = f.type === 'number' ? (raw === '' ? null : Number(raw)) : raw;
      });
      const msg = validate && validate(values, b.dataset.v);
      if (msg) { wrap.querySelector('#dfError').textContent = msg; return; }
      close({ action: b.dataset.v, values });
    });
  });
}
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00+05:30') - new Date(a + 'T12:00:00+05:30')) / 864e5);

// ---------- Router ----------
const NAV_PARENT = { lectures: 'more', syllabus: 'more', formulas: 'more', habits: 'more', analytics: 'more', settings: 'more',
  editExam: 'home', taskForm: 'planner', weekReport: 'planner',
  revTopic: 'revision', revForm: 'revision', lecForm: 'more',
  sylAdd: 'more', formulaForm: 'more', formulaCards: 'more' };
// Modules register a function here that attaches their buttons after the screen is drawn
const binders = {};
let current = 'home', currentArg = null, timer = null;

function rerender() { return go(current, currentArg, { keepScroll: true }); }

async function go(route, arg = null, opts = {}) {
  if (!views[route]) route = 'home';
  if (openModal) openModal();
  // Phone Back button support: remember each screen in browser history
  if (!opts.keepScroll && !opts.fromHistory) {
    const state = { route, arg };
    if (!history.state || route === 'home') history.replaceState(state, '');
    else if (history.state.route !== route || history.state.arg !== arg) history.pushState(state, '');
  }
  current = route; currentArg = arg;
  const view = document.getElementById('view');
  try {
    view.innerHTML = await views[route](arg);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="card"><h3>Something went wrong</h3><p class="small">${esc(e.message)}</p></div>`;
    toast('Could not load this screen', true);
  }
  if (!opts.keepScroll) { view.style.animation = 'none'; void view.offsetWidth; view.style.animation = ''; window.scrollTo(0, 0); }
  const navKey = NAV_PARENT[route] || route;
  document.querySelectorAll('#bottomnav button').forEach(b => b.classList.toggle('active', b.dataset.route === navKey));

  if (route === 'editExam') bindExamForm(arg);
  if (binders[route]) { try { binders[route](arg); } catch (e) { console.error(e); toast('Screen error: ' + e.message, true); } }
  clearInterval(timer);
  if (['home', 'nda', 'cet'].includes(route)) timer = setInterval(refreshCountdowns, 30000);
}

async function refreshCountdowns() {
  const exams = await getExams();
  for (const k of ['nda', 'cet']) {
    const el = document.getElementById('cd-' + k);
    if (!el) continue;
    const p = countdownParts(exams[k]);
    const b = el.querySelectorAll('b');
    b[0].textContent = p.days; b[1].textContent = p.hours; b[2].textContent = p.mins;
  }
}

function bindExamForm(key) {
  document.getElementById('examForm').addEventListener('submit', async e => {
    e.preventDefault();
    const date = document.getElementById('exDate').value.slice(0, 16);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date)) return toast('Please choose a valid date and time', true);
    try {
      const ex = (await getExams())[key];
      await DB.setSetting('exam_' + key, { ...ex, date, official: document.getElementById('exOfficial').value === '1' });
      toast('Exam date saved');
      go('home');
    } catch (err) { toast('Save failed: ' + err.message, true); }
  });
}

// ---------- Events ----------
document.getElementById('bottomnav').addEventListener('click', e => {
  const b = e.target.closest('button[data-route]');
  if (b) go(b.dataset.route);
});
document.getElementById('view').addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) { e.preventDefault(); return go(g.dataset.go); }
  const ed = e.target.closest('[data-edit-exam]');
  if (ed) { e.preventDefault(); go('editExam', ed.dataset.editExam); }
});
window.addEventListener('popstate', e => {
  if (openModal) { openModal(); history.pushState(history.state || { route: current, arg: currentArg }, ''); return; }
  const st = e.state || { route: 'home', arg: null };
  go(st.route, st.arg, { fromHistory: true });
});

// When you come back to the app (e.g. next morning), refresh the date and today's screens
let lastDay = todayKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const now = todayKey();
  if (now !== lastDay) {
    document.getElementById('todayLabel').textContent = prettyDate();
    if (typeof plannerDate !== 'undefined' && plannerDate === lastDay) plannerDate = now;
    if (typeof habitDate !== 'undefined' && habitDate === lastDay) habitDate = now;
    lastDay = now;
    return rerender();
  }
  if (['home', 'nda', 'cet'].includes(current)) rerender();
});

// ---------- Start ----------
// Waits until every script (planner.js etc.) has loaded, then opens storage and shows Home
window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('todayLabel').textContent = prettyDate();
  // Ask Chrome to keep this app's data permanently (protects it from automatic clean-up)
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  DB.open().then(() => go('home')).catch(err => {
    document.getElementById('view').innerHTML =
      `<div class="card"><h3>Storage unavailable</h3><p class="small">${esc(err.message)} Try Chrome, and don't use Incognito.</p></div>`;
  });
});

// Offline / online notice
window.addEventListener('offline', () => toast('You are offline. Everything still works and saves on your phone.'));
window.addEventListener('online', () => toast('Back online'));

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('service-worker.js').catch(console.warn));
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('App updated to the latest version ✨');
    hadController = true;
  });
}
