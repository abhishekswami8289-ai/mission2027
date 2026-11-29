/* MISSION 2027 — Stage 2: Smart Daily Planner
   Task record saved in the "tasks" store:
   { id, date:'YYYY-MM-DD', exam:'nda'|'cet', subject, chapter, title, priority:'high'|'medium'|'low',
     plannedMin, actualMin, done, originId, carriedFrom, carriedTo, createdAt, updatedAt } */

const SUBJECTS = {
  nda: ['Mathematics', 'English', 'Physics', 'Chemistry', 'General Science', 'History', 'Geography', 'Polity', 'Other'],
  cet: ['Physics', 'Chemistry', 'Mathematics', 'Other']
};
const EXAM_LABEL = { nda: 'NDA', cet: 'CET' };
const PRIORITY = { high: 'High', medium: 'Medium', low: 'Low' };
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };

let plannerDate = null;      // date shown in the planner
let plannerFilter = 'all';   // all | nda | cet
let reportEnd = null;        // last day of the weekly report

const shortDate = key => new Date(key + 'T12:00:00+05:30')
  .toLocaleDateString('en-IN', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const sigOf = t => [t.exam, t.subject, (t.chapter || '').trim().toLowerCase(), (t.title || '').trim().toLowerCase()].join('|');
const sortTasks = (a, b) => (a.done - b.done) || (PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]) || ((a.createdAt || 0) - (b.createdAt || 0));
const minutes = v => Math.max(0, Math.round(Number(v) || 0));

// Unfinished tasks from earlier days that can be brought to `target`.
// Skips tasks already moved, and anything already on the target day (same origin or same content).
function carryCandidates(all, target) {
  const onTarget = all.filter(t => t.date === target);
  const keys = new Set(onTarget.map(t => t.originId || t.id));
  const sigs = new Set(onTarget.map(sigOf));
  const best = new Map();
  all.filter(t => !t.done && !t.carriedTo && t.date < target).forEach(t => {
    const key = t.originId || t.id;
    if (keys.has(key) || sigs.has(sigOf(t))) return;
    const prev = best.get(key);
    if (!prev || prev.date < t.date) best.set(key, t);
  });
  return [...best.values()];
}

function taskCard(t) {
  const moved = !!t.carriedTo;
  return `<div class="task ${t.done ? 'done' : ''} ${moved ? 'moved' : ''} pr-${t.priority}">
    ${moved ? `<span class="chk off" title="Moved">↪</span>`
            : `<button class="chk" data-toggle="${t.id}" aria-label="Mark done">${t.done ? '✓' : ''}</button>`}
    <div class="task-body">
      <div class="task-title">${esc(t.title || t.chapter || t.subject)}</div>
      <div class="task-meta"><span class="tag ${t.exam}">${EXAM_LABEL[t.exam]}</span>
        ${esc(t.subject)}${t.chapter && t.title ? ' · ' + esc(t.chapter) : ''} · <span class="pr">${PRIORITY[t.priority]}</span></div>
      <div class="task-meta">⏱ ${hm(t.plannedMin)} planned · ${t.actualMin ? `<b class="ok">${hm(t.actualMin)} studied</b>` : 'no time logged'}
        ${t.carriedFrom ? ` · ↪ from ${shortDate(t.carriedFrom)}` : ''}${moved ? ` · moved to ${shortDate(t.carriedTo)}` : ''}</div>
    </div>
    <div class="task-actions">
      <button class="icon-btn" data-edit-task="${t.id}" aria-label="Edit">✎</button>
      <button class="icon-btn" data-del-task="${t.id}" aria-label="Delete">🗑</button>
    </div>
  </div>`;
}

// ---------- Planner screen ----------
views.planner = async () => {
  const today = todayKey();
  if (!plannerDate) plannerDate = today;
  const all = await DB.getAll('tasks');
  const dayTasks = all.filter(t => t.date === plannerDate);
  const active = dayTasks.filter(t => !t.carriedTo);
  const shown = dayTasks.filter(t => plannerFilter === 'all' || t.exam === plannerFilter).sort(sortTasks);
  const done = active.filter(t => t.done).length;
  const planned = active.reduce((a, t) => a + minutes(t.plannedMin), 0);
  const actual = dayTasks.reduce((a, t) => a + minutes(t.actualMin), 0);
  const pct = active.length ? (done / active.length) * 100 : 0;
  const carry = plannerDate >= today ? carryCandidates(all, plannerDate) : [];
  const tab = (k, n) => `<button class="seg ${plannerFilter === k ? 'on' : ''}" data-filter="${k}">${n}</button>`;

  return `<div id="plannerRoot">
    <div class="datebar">
      <button class="icon-btn" data-day="-1" aria-label="Previous day">‹</button>
      <div class="datebar-mid">
        <b>${plannerDate === today ? 'Today' : shortDate(plannerDate)}</b>
        <span class="small">${plannerDate === today ? shortDate(today) : (plannerDate < today ? 'Past day' : 'Upcoming')}</span>
      </div>
      <button class="icon-btn" data-day="1" aria-label="Next day">›</button>
    </div>
    ${plannerDate !== today ? `<div style="text-align:center;margin:-4px 0 10px"><button class="btn ghost sm" data-day="today">Jump to today</button></div>` : ''}

    <div class="card ring-row">
      ${ring(pct)}
      <div style="flex:1">
        <h3>Daily progress</h3>
        ${active.length ? `<div class="big">${done}/${active.length}</div><p class="small">tasks completed</p>`
                        : `<p class="empty">No tasks for this day.</p>`}
      </div>
    </div>
    <div class="grid2">
      <div class="card"><h3>Planned</h3><div class="big">${hm(planned)}</div></div>
      <div class="card"><h3>Studied</h3><div class="big">${hm(actual)}</div>
        ${planned ? `<div class="bar"><i style="width:${Math.min(100, actual / planned * 100)}%"></i></div>` : ''}</div>
    </div>

    ${carry.length ? `<div class="card carry">
        <p><b>${carry.length}</b> unfinished task${carry.length > 1 ? 's' : ''} from earlier days.</p>
        <button class="btn sm" data-carry="1" style="margin-top:8px">Bring to ${plannerDate === today ? 'today' : shortDate(plannerDate)}</button>
      </div>` : ''}

    <div class="segs">${tab('all', 'All')}${tab('nda', 'NDA')}${tab('cet', 'MHT CET')}</div>

    ${shown.length ? shown.map(taskCard).join('')
      : `<div class="card coming" style="padding:28px 16px"><div class="ic">📝</div>
           <p class="empty">${dayTasks.length ? 'No tasks in this category.' : 'Nothing planned yet. Add your first task.'}</p></div>`}

    <div class="row">
      <button class="btn" data-add="1" style="flex:1">＋ Add task</button>
      <button class="btn ghost" data-go="weekReport">Weekly report</button>
    </div>
  </div>`;
};

binders.planner = () => {
  const root = document.getElementById('plannerRoot');
  root.addEventListener('click', async e => {
    const el = e.target.closest('button');
    if (!el) return;
    const d = el.dataset;
    try {
      if (d.day) {
        plannerDate = d.day === 'today' ? todayKey() : addDays(plannerDate, Number(d.day));
        return go('planner');
      }
      if (d.filter) { plannerFilter = d.filter; return rerender(); }
      if (d.add) return go('taskForm', null);
      if (d.editTask) return go('taskForm', d.editTask);
      if (d.delTask) return deleteTask(d.delTask);
      if (d.toggle) return toggleTask(d.toggle);
      if (d.carry) return carryForward();
    } catch (err) { console.error(err); toast('Could not save: ' + err.message, true); }
  });
};

async function toggleTask(id) {
  const t = await DB.get('tasks', id);
  if (!t) return;
  if (!t.done) {
    const v = await ask({ title: 'Task completed 🎯', message: 'How many minutes did you actually study for it?',
      input: { type: 'number', value: t.actualMin || t.plannedMin || 0, min: 0, max: 960 }, okText: 'Mark done' });
    if (v === null) return;
    const m = minutes(v);
    if (m > 960) return toast('That is more than 16 hours. Please check the minutes.', true);
    Object.assign(t, { done: true, actualMin: m });
  } else {
    t.done = false;
  }
  t.updatedAt = Date.now();
  await DB.put('tasks', t);
  toast(t.done ? 'Well done! Task completed' : 'Marked as not done');
  rerender();
}

async function deleteTask(id) {
  const t = await DB.get('tasks', id);
  if (!t) return;
  const ok = await ask({ title: 'Delete this task?', message: `"${t.title || t.chapter || t.subject}" will be removed permanently.`,
    okText: 'Delete', danger: true });
  if (!ok) return;
  await DB.remove('tasks', id);
  toast('Task deleted');
  rerender();
}

async function carryForward() {
  const all = await DB.getAll('tasks');
  const target = plannerDate;
  const list = carryCandidates(all, target);
  if (!list.length) return toast('Nothing to bring forward');
  const now = Date.now();
  for (const t of list) {
    await DB.put('tasks', {
      ...t, id: DB.uid(), date: target, done: false, actualMin: 0,
      originId: t.originId || t.id, carriedFrom: t.date, carriedTo: null, createdAt: now, updatedAt: now
    });
    await DB.put('tasks', { ...t, carriedTo: target, updatedAt: now });
  }
  toast(`${list.length} task${list.length > 1 ? 's' : ''} brought forward`);
  rerender();
}

// ---------- Add / edit task ----------
views.taskForm = async id => {
  const all = await DB.getAll('tasks');
  const existing = id ? all.find(t => t.id === id) : null;
  if (id && !existing) throw new Error('This task no longer exists.');
  const t = existing || { exam: plannerFilter === 'cet' ? 'cet' : 'nda', subject: '', chapter: '', title: '',
    priority: 'medium', plannedMin: 60, actualMin: 0, date: plannerDate || todayKey(), done: false };
  const opts = (list, sel) => list.map(v => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');

  return `<p class="section-title">${existing ? 'Edit task' : 'New task'}</p>
  <div class="card">
    <form id="taskForm" novalidate>
      <label>Exam</label>
      <div class="segs" id="examSegs">
        <button type="button" class="seg ${t.exam === 'nda' ? 'on' : ''}" data-exam="nda">NDA</button>
        <button type="button" class="seg ${t.exam === 'cet' ? 'on' : ''}" data-exam="cet">MHT CET</button>
      </div>
      <label for="fSubject">Subject</label>
      <select id="fSubject">${opts(SUBJECTS[t.exam], t.subject)}</select>
      <label for="fChapter">Chapter</label>
      <input id="fChapter" list="chapterList" value="${esc(t.chapter)}" placeholder="e.g. Trigonometry" autocomplete="off">
      <datalist id="chapterList"></datalist>
      <label for="fTitle">What will you do?</label>
      <input id="fTitle" value="${esc(t.title)}" placeholder="e.g. Lecture 5 + 30 practice questions" maxlength="120">
      <label for="fPriority">Priority</label>
      <select id="fPriority">${Object.entries(PRIORITY).map(([k, v]) => `<option value="${k}" ${k === t.priority ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <label for="fDate">Date</label>
      <input id="fDate" type="date" value="${esc(t.date)}">
      <label for="fPlanned">Planned time (minutes)</label>
      <input id="fPlanned" type="number" inputmode="numeric" min="1" max="960" value="${minutes(t.plannedMin) || ''}">
      <div class="chips">${[30, 45, 60, 90, 120, 180].map(m => `<button type="button" class="chip" data-min="${m}">${m < 60 ? m + 'm' : (m / 60) + 'h'}</button>`).join('')}</div>
      <label for="fActual">Actual time studied (minutes)</label>
      <input id="fActual" type="number" inputmode="numeric" min="0" max="960" value="${minutes(t.actualMin) || ''}" placeholder="Fill in after studying">
      ${existing ? `<label class="check"><input type="checkbox" id="fDone" ${t.done ? 'checked' : ''}> Completed</label>` : ''}
      <p class="form-error" id="formError"></p>
      <div class="row">
        <button type="submit" class="btn" style="flex:1">${existing ? 'Save changes' : 'Add task'}</button>
        <button type="button" class="btn ghost" data-go="planner">Cancel</button>
      </div>
    </form>
  </div>`;
};

binders.taskForm = async id => {
  const form = document.getElementById('taskForm');
  const all = await DB.getAll('tasks');
  const syllabus = await DB.getAll('syllabus');
  let exam = form.querySelector('.seg.on').dataset.exam;
  const $ = s => document.getElementById(s);

  // Suggest chapters you have used before (and syllabus chapters once Stage 4 adds them)
  const fillChapters = () => {
    const subj = $('fSubject').value;
    const names = new Set([
      ...all.filter(t => t.exam === exam && t.subject === subj && t.chapter).map(t => t.chapter),
      ...syllabus.filter(c => c.exam === exam && c.subject === subj && c.name).map(c => c.name)]);
    $('chapterList').innerHTML = [...names].sort().map(n => `<option value="${esc(n)}">`).join('');
  };
  fillChapters();
  $('fSubject').addEventListener('change', fillChapters);

  form.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.exam) {
      exam = b.dataset.exam;
      form.querySelectorAll('[data-exam]').forEach(x => x.classList.toggle('on', x === b));
      $('fSubject').innerHTML = SUBJECTS[exam].map(v => `<option>${esc(v)}</option>`).join('');
      fillChapters();
    }
    if (b.dataset.min) $('fPlanned').value = b.dataset.min;
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = msg => { $('formError').textContent = msg; return false; };
    const chapter = $('fChapter').value.trim(), title = $('fTitle').value.trim();
    const date = $('fDate').value, planned = Number($('fPlanned').value), actual = $('fActual').value === '' ? 0 : Number($('fActual').value);
    if (!chapter && !title) return err('Enter a chapter or describe what you will do.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err('Choose a valid date.');
    if (!planned || planned < 1 || planned > 960) return err('Planned time must be between 1 and 960 minutes.');
    if (actual < 0 || actual > 960 || Number.isNaN(actual)) return err('Actual time must be between 0 and 960 minutes.');

    const old = id ? all.find(t => t.id === id) : null;
    const now = Date.now();
    const task = {
      ...(old || {}), id: old ? old.id : DB.uid(), date, exam, subject: $('fSubject').value, chapter, title,
      priority: $('fPriority').value, plannedMin: Math.round(planned), actualMin: Math.round(actual),
      done: $('fDone') ? $('fDone').checked : false, createdAt: old ? old.createdAt : now, updatedAt: now
    };
    const dup = all.find(t => t.id !== task.id && t.date === date && sigOf(t) === sigOf(task));
    if (dup && !(await ask({ title: 'Similar task exists', message: 'This day already has the same task. Add it anyway?', okText: 'Add anyway' }))) return;
    try {
      await DB.put('tasks', task);
      plannerDate = date;
      toast(old ? 'Task updated' : 'Task added');
      go('planner');
    } catch (ex) { err('Could not save: ' + ex.message); }
  });
};

// ---------- Weekly report ----------
views.weekReport = async () => {
  if (!reportEnd) reportEnd = plannerDate || todayKey();
  const start = addDays(reportEnd, -6);
  const all = (await DB.getAll('tasks')).filter(t => t.date >= start && t.date <= reportEnd);
  const active = all.filter(t => !t.carriedTo);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const key = addDays(start, i);
    const ts = all.filter(t => t.date === key), act = ts.filter(t => !t.carriedTo);
    days.push({ key, planned: act.reduce((a, t) => a + minutes(t.plannedMin), 0), actual: ts.reduce((a, t) => a + minutes(t.actualMin), 0),
      done: act.filter(t => t.done).length, total: act.length });
  }
  const P = days.reduce((a, d) => a + d.planned, 0), A = days.reduce((a, d) => a + d.actual, 0);
  const done = active.filter(t => t.done).length;
  const maxDay = Math.max(1, ...days.map(d => Math.max(d.planned, d.actual)));
  const bySubject = {};
  all.forEach(t => { const k = `${EXAM_LABEL[t.exam]} · ${t.subject}`; bySubject[k] = (bySubject[k] || 0) + minutes(t.actualMin); });
  const subj = Object.entries(bySubject).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]);
  const maxSubj = Math.max(1, ...subj.map(s => s[1]));
  const examMin = ex => all.filter(t => t.exam === ex).reduce((a, t) => a + minutes(t.actualMin), 0);

  return `<div id="reportRoot">
    <div class="datebar">
      <button class="icon-btn" data-week="-7" aria-label="Previous week">‹</button>
      <div class="datebar-mid"><b>Weekly report</b><span class="small">${shortDate(start)} – ${shortDate(reportEnd)}</span></div>
      <button class="icon-btn" data-week="7" aria-label="Next week">›</button>
    </div>
    ${!active.length ? `<div class="card coming"><div class="ic">📊</div><p class="empty">No tasks in this week yet.</p></div>` : `
    <div class="grid2">
      <div class="card"><h3>Studied</h3><div class="big">${hm(A)}</div><p class="small">of ${hm(P)} planned</p></div>
      <div class="card"><h3>Time achieved</h3><div class="big">${P ? Math.round(A / P * 100) : 0}%</div><p class="small">studied vs planned</p></div>
      <div class="card"><h3>Tasks done</h3><div class="big">${done}/${active.length}</div><p class="small">${Math.round(done / active.length * 100)}% completion</p></div>
      <div class="card"><h3>Daily average</h3><div class="big">${hm(A / 7)}</div><p class="small">per day</p></div>
    </div>
    <div class="card" style="margin-top:12px"><h3>Planned vs studied</h3>
      <div class="legend"><span><i class="lg-p"></i>Planned</span><span><i class="lg-a"></i>Studied</span></div>
      <div class="pvsa">${days.map(d => `<div class="pvsa-day">
          <div class="pvsa-bars"><i class="p" style="height:${d.planned / maxDay * 100}%"></i><i class="a" style="height:${d.actual / maxDay * 100}%"></i></div>
          <span>${shortDate(d.key).split(',')[0]}</span><small>${d.total ? d.done + '/' + d.total : '–'}</small></div>`).join('')}</div>
    </div>
    <div class="card"><h3>By exam</h3>
      <p class="small">NDA: <b>${hm(examMin('nda'))}</b> · MHT CET: <b>${hm(examMin('cet'))}</b></p></div>
    <div class="card"><h3>By subject</h3>
      ${subj.length ? subj.map(([k, m]) => `<div class="subj-row"><div class="subj-top"><span>${esc(k)}</span><b>${hm(m)}</b></div>
          <div class="bar"><i style="width:${m / maxSubj * 100}%"></i></div></div>`).join('')
        : `<p class="empty">No study time logged yet. Record actual minutes when you finish tasks.</p>`}
    </div>`}
    <div class="row"><button class="btn ghost" data-go="planner" style="flex:1">Back to planner</button></div>
  </div>`;
};

binders.weekReport = () => {
  document.getElementById('reportRoot').addEventListener('click', e => {
    const b = e.target.closest('[data-week]');
    if (b) { reportEnd = addDays(reportEnd, Number(b.dataset.week)); rerender(); }
  });
};
