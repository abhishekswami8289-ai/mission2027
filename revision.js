/* MISSION 2027 — Stage 3: Revision Tracker
   Record in "revisions" store:
   { id, exam, subject, chapter, learnedDate, intervals:[1,3,7,15,30],
     schedule:[{ n, day, date, done, doneDate, confidence:'weak'|'okay'|'strong' }],
     source:'manual'|'lecture', lectureId, createdAt, updatedAt } */

const DEFAULT_INTERVALS = [1, 3, 7, 15, 30];
const CONF = { weak: { l: 'Weak', e: '😟' }, okay: { l: 'Okay', e: '😐' }, strong: { l: 'Strong', e: '😎' } };

const getIntervals = () => DB.getSetting('rev_intervals', DEFAULT_INTERVALS);

// "1, 3, 7" -> [1,3,7]; returns null if not valid (1–10 increasing whole numbers, max 365)
function parseIntervals(str) {
  const a = String(str).split(/[,\s]+/).filter(Boolean).map(Number);
  if (!a.length || a.length > 10) return null;
  if (a.some(n => !Number.isInteger(n) || n < 1 || n > 365)) return null;
  for (let i = 1; i < a.length; i++) if (a[i] <= a[i - 1]) return null;
  return a;
}

// Builds revision dates; keeps already-completed revisions when a topic is edited
function buildSchedule(learned, intervals, old = []) {
  return intervals.map((d, i) => {
    const base = { n: i + 1, day: d, date: addDays(learned, d), done: false };
    const o = old[i];
    return o && o.done ? { ...base, done: true, doneDate: o.doneDate, confidence: o.confidence } : base;
  });
}
const nextDue = r => (r.schedule || []).find(s => !s.done);
function needsAttention(r) {
  const rated = (r.schedule || []).filter(s => s.done && s.confidence);
  const last = rated[rated.length - 1];
  return (last && last.confidence === 'weak') || rated.filter(s => s.confidence === 'weak').length >= 2;
}
const revKey = x => [x.exam, x.subject, (x.chapter || '').trim().toLowerCase()].join('|');

// Chapter names already used anywhere in the app (for suggestions)
async function chapterSuggestions(exam, subject) {
  const [t, l, s, r] = await Promise.all(['tasks', 'lectures', 'syllabus', 'revisions'].map(x => DB.getAll(x)));
  const set = new Set();
  [...t, ...l, ...r].forEach(x => { if (x.exam === exam && x.subject === subject && x.chapter) set.add(x.chapter); });
  s.forEach(c => { if (c.exam === exam && c.subject === subject && c.name) set.add(c.name); });
  return [...set].sort();
}

// Used by the Lecture Tracker too. Returns false if the topic already exists.
async function addRevisionTopic({ exam, subject, chapter, learnedDate, intervals, source = 'manual', lectureId = null }) {
  const all = await DB.getAll('revisions');
  if (all.some(r => revKey(r) === revKey({ exam, subject, chapter }))) return false;
  const iv = intervals || await getIntervals();
  const now = Date.now();
  await DB.put('revisions', { id: DB.uid(), exam, subject, chapter, learnedDate, intervals: iv,
    schedule: buildSchedule(learnedDate, iv), source, lectureId, createdAt: now, updatedAt: now });
  return true;
}

function revItem(r, today) {
  const s = nextDue(r);
  const late = s && s.date < today ? daysBetween(s.date, today) : 0;
  const doneCount = r.schedule.filter(x => x.done).length;
  const canDo = s && s.date <= today;
  return `<div class="item ${late ? 'overdue' : (s && s.date === today ? 'today' : '')}" data-open="${r.id}"
      data-search="${esc((r.chapter + ' ' + r.subject + ' ' + EXAM_LABEL[r.exam]).toLowerCase())}">
    <div class="item-body">
      <div class="item-title">${esc(r.chapter)}</div>
      <div class="item-meta"><span class="tag ${r.exam}">${EXAM_LABEL[r.exam]}</span> ${esc(r.subject)}
        ${needsAttention(r) ? ' <span class="warn-badge">NEEDS ATTENTION</span>' : ''}</div>
      <div class="item-meta">${s ? `Revision ${s.n} of ${r.schedule.length} (Day ${s.day}) · ` +
          (late ? `<span class="late">${late} day${late > 1 ? 's' : ''} overdue</span>` : s.date === today ? 'Due today' : shortDate(s.date))
        : `<span class="ok" style="color:var(--accent)">All ${doneCount} revisions complete ✓</span>`}</div>
    </div>
    ${canDo ? `<button class="plus" data-rev-done="${r.id}">Done</button>` : ''}
  </div>`;
}

// ---------- Revision screen ----------
views.revision = async () => {
  const today = todayKey();
  const all = await DB.getAll('revisions');
  const withNext = all.map(r => ({ r, s: nextDue(r) }));
  const byDate = (a, b) => a.s.date.localeCompare(b.s.date);
  const overdue = withNext.filter(x => x.s && x.s.date < today).sort(byDate);
  const due = withNext.filter(x => x.s && x.s.date === today);
  const upcoming = withNext.filter(x => x.s && x.s.date > today && x.s.date <= addDays(today, 7)).sort(byDate);
  const iv = await getIntervals();
  const section = (title, list, emptyMsg) => `<p class="section-title">${title}</p>` +
    (list.length ? list.map(x => revItem(x.r, today)).join('') : `<p class="empty" style="margin-bottom:8px">${emptyMsg}</p>`);

  return `<div id="revRoot">
    <div class="stat-row">
      <div class="stat red"><b>${overdue.length}</b><span>Overdue</span></div>
      <div class="stat green"><b>${due.length}</b><span>Due today</span></div>
      <div class="stat"><b>${all.length}</b><span>Topics</span></div>
    </div>
    ${overdue.length ? `<div class="card carry" style="border-color:rgba(255,107,122,.5)">⚠️ You have <b>${overdue.length}</b> overdue revision${overdue.length > 1 ? 's' : ''}. Clear these first.</div>` : ''}
    <div class="row" style="margin-top:0">
      <button class="btn" data-go="revForm" style="flex:1">＋ Add topic</button>
      <button class="btn ghost" data-gaps="1">Gaps: ${iv.join(', ')}</button>
    </div>
    ${!all.length ? `<div class="card coming" style="margin-top:14px"><div class="ic">🔁</div>
        <p class="empty">No topics yet. Add a chapter you have learned, and the app will schedule its revisions
        (Day ${iv.join(', ')}).</p></div>` : `
      ${overdue.length ? section('Overdue', overdue, '') : ''}
      ${section('Due today', due, 'Nothing due today. 👍')}
      ${section('Next 7 days', upcoming, 'Nothing scheduled in the next 7 days.')}
      <p class="section-title">All topics</p>
      <input class="search" id="revSearch" type="search" placeholder="Search chapter or subject…">
      <div id="revAll">${[...all].sort((a, b) => a.chapter.localeCompare(b.chapter)).map(r => revItem(r, today)).join('')}</div>
      <p class="empty" id="revNoMatch" style="display:none">No matching topics.</p>`}
  </div>`;
};

binders.revision = () => {
  const root = document.getElementById('revRoot');
  const search = document.getElementById('revSearch');
  if (search) search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    document.querySelectorAll('#revAll .item').forEach(el => {
      const ok = !q || el.dataset.search.includes(q);
      el.style.display = ok ? '' : 'none';
      if (ok) shown++;
    });
    document.getElementById('revNoMatch').style.display = shown ? 'none' : '';
  });
  root.addEventListener('click', async e => {
    try {
      const done = e.target.closest('[data-rev-done]');
      if (done) { e.stopPropagation(); return completeRevision(done.dataset.revDone); }
      if (e.target.closest('[data-gaps]')) return editDefaultGaps();
      const open = e.target.closest('[data-open]');
      if (open) return go('revTopic', open.dataset.open);
    } catch (err) { console.error(err); toast('Error: ' + err.message, true); }
  });
};

async function editDefaultGaps() {
  const cur = await getIntervals();
  const res = await dialogForm({ title: 'Default revision gaps',
    message: 'Days after learning, separated by commas. Used for new topics only.',
    fields: [{ id: 'g', label: 'Days', value: cur.join(', '), placeholder: '1, 3, 7, 15, 30' }],
    buttons: [{ label: 'Save', value: 'save' }, { label: 'Reset to 1,3,7,15,30', value: 'reset', cls: 'ghost' }],
    validate: (v, a) => a === 'reset' || parseIntervals(v.g) ? '' : 'Use increasing whole numbers, e.g. 1, 3, 7, 15, 30 (max 10 values, up to 365).' });
  if (!res) return;
  const iv = res.action === 'reset' ? DEFAULT_INTERVALS : parseIntervals(res.values.g);
  await DB.setSetting('rev_intervals', iv);
  toast('Default gaps saved');
  rerender();
}

// Marks the next pending revision of a topic as done with a confidence rating
async function completeRevision(id, stageN = null) {
  const r = await DB.get('revisions', id);
  if (!r) return;
  const s = stageN ? r.schedule.find(x => x.n === stageN) : nextDue(r);
  if (!s) return;
  const res = await dialogForm({ title: 'How confident are you?', message: `${r.chapter} · Revision ${s.n}`,
    buttons: Object.entries(CONF).map(([k, c]) => ({ label: `${c.e} ${c.l}`, value: k, cls: k === 'weak' ? 'ghost' : '' })) });
  if (!res) return;
  Object.assign(s, { done: true, doneDate: todayKey(), confidence: res.action });
  r.updatedAt = Date.now();
  await DB.put('revisions', r);
  toast(nextDue(r) ? `Revision ${s.n} done ${CONF[res.action].e}` : 'All revisions completed for this topic 🎉');
  rerender();
}

// ---------- Topic detail & history ----------
views.revTopic = async id => {
  const r = await DB.get('revisions', id);
  if (!r) throw new Error('This topic no longer exists.');
  const today = todayKey();
  const next = nextDue(r);
  const lastDone = [...r.schedule].reverse().find(s => s.done);
  const done = r.schedule.filter(s => s.done).length;
  return `<div id="revTopicRoot">
    <div class="card">
      <div class="item-meta"><span class="tag ${r.exam}">${EXAM_LABEL[r.exam]}</span> ${esc(r.subject)}
        ${needsAttention(r) ? ' <span class="warn-badge">NEEDS ATTENTION</span>' : ''}</div>
      <h2 style="margin:6px 0 4px">${esc(r.chapter)}</h2>
      <p class="small">Learned ${shortDate(r.learnedDate)} · Gaps: Day ${r.intervals.join(', ')}${r.source === 'lecture' ? ' · added from Lecture Tracker' : ''}</p>
      <div class="bar"><i style="width:${done / r.schedule.length * 100}%"></i></div>
      <p class="small" style="margin-top:6px">${done} of ${r.schedule.length} revisions done</p>
    </div>
    <p class="section-title">Revision history</p>
    <div class="card"><ul class="tl">
      ${r.schedule.map(s => {
        let cls = '', txt;
        if (s.done) {
          const d = daysBetween(s.date, s.doneDate);
          cls = 'done';
          txt = `Done ${shortDate(s.doneDate)} · ${d > 0 ? `<span class="late">${d}d late</span>` : 'on time'} · ${CONF[s.confidence] ? CONF[s.confidence].e + ' ' + CONF[s.confidence].l : ''}`;
        } else if (s.date < today) { cls = 'over'; txt = `<span class="late">Overdue since ${shortDate(s.date)}</span>`; }
        else if (s.date === today) { cls = 'today'; txt = 'Due today'; }
        else txt = 'Scheduled ' + shortDate(s.date);
        const canDo = next && s.n === next.n && s.date <= today;
        return `<li><span class="dot ${cls}"></span><div style="flex:1"><b>Revision ${s.n}</b> <span class="small">· Day ${s.day}</span>
          <div class="item-meta">${txt}</div></div>
          ${canDo ? `<button class="plus" data-do="${s.n}">Done</button>` : ''}
          ${lastDone && s.n === lastDone.n ? `<button class="icon-btn" data-undo="${s.n}" aria-label="Undo">↺</button>` : ''}</li>`;
      }).join('')}
    </ul></div>
    <div class="row">
      <button class="btn ghost" data-go="revision" style="flex:1">Back</button>
      <button class="btn ghost" data-edit="1">✎ Edit</button>
      <button class="btn danger" data-del="1">Delete</button>
    </div>
  </div>`;
};

binders.revTopic = id => {
  document.getElementById('revTopicRoot').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.do) return completeRevision(id, Number(b.dataset.do));
      if (b.dataset.undo) {
        if (!(await ask({ title: 'Undo this revision?', message: 'It will be marked as not done.', okText: 'Undo' }))) return;
        const r = await DB.get('revisions', id);
        const s = r.schedule.find(x => x.n === Number(b.dataset.undo));
        Object.assign(s, { done: false, doneDate: null, confidence: null });
        await DB.put('revisions', r); toast('Revision undone'); return rerender();
      }
      if (b.dataset.edit) return go('revForm', id);
      if (b.dataset.del) {
        if (!(await ask({ title: 'Delete this topic?', message: 'Its full revision history will be removed.', okText: 'Delete', danger: true }))) return;
        await DB.remove('revisions', id); toast('Topic deleted'); return go('revision');
      }
    } catch (err) { console.error(err); toast('Error: ' + err.message, true); }
  });
};

// ---------- Add / edit topic ----------
views.revForm = async id => {
  const r = id ? await DB.get('revisions', id) : null;
  const iv = r ? r.intervals : await getIntervals();
  const t = r || { exam: 'nda', subject: SUBJECTS.nda[0], chapter: '', learnedDate: todayKey() };
  return `<p class="section-title">${r ? 'Edit topic' : 'New revision topic'}</p>
  <div class="card"><form id="revForm" novalidate>
    <label>Exam</label>
    <div class="segs">
      <button type="button" class="seg ${t.exam === 'nda' ? 'on' : ''}" data-exam="nda">NDA</button>
      <button type="button" class="seg ${t.exam === 'cet' ? 'on' : ''}" data-exam="cet">MHT CET</button>
    </div>
    <label for="rSubject">Subject</label>
    <select id="rSubject">${SUBJECTS[t.exam].map(v => `<option ${v === t.subject ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
    <label for="rChapter">Chapter</label>
    <input id="rChapter" list="rChapters" value="${esc(t.chapter)}" placeholder="e.g. Quadratic Equations" autocomplete="off" maxlength="100">
    <datalist id="rChapters"></datalist>
    <label for="rDate">Date you learned it</label>
    <input id="rDate" type="date" value="${esc(t.learnedDate)}">
    <label for="rGaps">Revision gaps (days after learning)</label>
    <input id="rGaps" value="${iv.join(', ')}" placeholder="1, 3, 7, 15, 30">
    ${r ? `<p class="small" style="margin-top:6px">Revisions already completed are kept.</p>` : ''}
    <p class="form-error" id="rError"></p>
    <div class="row">
      <button type="submit" class="btn" style="flex:1">${r ? 'Save changes' : 'Add topic'}</button>
      <button type="button" class="btn ghost" data-go="${r ? 'revision' : 'revision'}">Cancel</button>
    </div>
  </form></div>`;
};

binders.revForm = id => {
  const form = document.getElementById('revForm');
  const $ = s => document.getElementById(s);
  let exam = form.querySelector('.seg.on').dataset.exam;
  const fill = async () => {
    $('rChapters').innerHTML = (await chapterSuggestions(exam, $('rSubject').value)).map(n => `<option value="${esc(n)}">`).join('');
  };
  fill();
  $('rSubject').addEventListener('change', fill);
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-exam]');
    if (!b) return;
    exam = b.dataset.exam;
    form.querySelectorAll('[data-exam]').forEach(x => x.classList.toggle('on', x === b));
    $('rSubject').innerHTML = SUBJECTS[exam].map(v => `<option>${esc(v)}</option>`).join('');
    fill();
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = m => { $('rError').textContent = m; };
    const chapter = $('rChapter').value.trim(), date = $('rDate').value, iv = parseIntervals($('rGaps').value);
    if (!chapter) return err('Enter the chapter name.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err('Choose a valid date.');
    if (date > todayKey()) return err('The learning date cannot be in the future.');
    if (!iv) return err('Gaps must be increasing whole numbers, e.g. 1, 3, 7, 15, 30.');
    const subject = $('rSubject').value;
    try {
      if (id) {
        const all = await DB.getAll('revisions');
        if (all.some(x => x.id !== id && revKey(x) === revKey({ exam, subject, chapter }))) return err('This chapter is already in your revision list.');
        const r = all.find(x => x.id === id);
        Object.assign(r, { exam, subject, chapter, learnedDate: date, intervals: iv, schedule: buildSchedule(date, iv, r.schedule), updatedAt: Date.now() });
        await DB.put('revisions', r);
        toast('Topic updated');
        go('revTopic', id);
      } else {
        const ok = await addRevisionTopic({ exam, subject, chapter, learnedDate: date, intervals: iv });
        if (!ok) return err('This chapter is already in your revision list.');
        toast('Topic added. Revisions scheduled');
        go('revision');
      }
    } catch (ex) { err('Could not save: ' + ex.message); }
  });
};
