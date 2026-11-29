/* MISSION 2027 — Stage 4: Syllabus Tracker + NDA / MHT CET screens
   Record in "syllabus" store:
   { id, exam:'nda'|'cet', cls:'11'|'12'|'' (CET only), subject, name, status, order, createdAt, updatedAt }
   No chapters are pre-filled: you add them from your official syllabus. */

const SYL_SUBJECTS = {
  nda: ['Mathematics', 'English', 'Physics', 'Chemistry', 'General Science', 'History', 'Geography', 'Polity'],
  cet: ['Physics', 'Chemistry', 'Mathematics']
};
const STATUS = { not_started: 'Not Started', learning: 'Learning', completed: 'Completed', needs_revision: 'Needs Revision' };
let syl = { exam: 'nda', subject: 'all', cls: 'all', status: 'all' };

const sylLabel = c => c.subject + (c.exam === 'cet' && c.cls ? ' · Class ' + c.cls : '');
const pctOf = list => list.length ? list.filter(c => c.status === 'completed').length / list.length * 100 : 0;

// Per-subject (and per-class for CET) progress groups
function sylGroups(list, exam) {
  const groups = [];
  SYL_SUBJECTS[exam].forEach(s => {
    const classes = exam === 'cet' ? ['11', '12'] : [''];
    classes.forEach(cls => {
      const items = list.filter(c => c.subject === s && (exam !== 'cet' || c.cls === cls));
      if (items.length) groups.push({ subject: s, cls, items });
    });
  });
  return groups;
}

// ---------- Syllabus screen ----------
views.syllabus = async () => {
  const all = (await DB.getAll('syllabus')).filter(c => c.exam === syl.exam);
  const counts = Object.fromEntries(Object.keys(STATUS).map(k => [k, all.filter(c => c.status === k).length]));
  const groups = sylGroups(all, syl.exam);
  const shown = all.filter(c => (syl.subject === 'all' || c.subject === syl.subject) &&
      (syl.cls === 'all' || syl.exam !== 'cet' || c.cls === syl.cls) && (syl.status === 'all' || c.status === syl.status))
    .sort((a, b) => (SYL_SUBJECTS[a.exam].indexOf(a.subject) - SYL_SUBJECTS[b.exam].indexOf(b.subject)) ||
      (a.cls || '').localeCompare(b.cls || '') || (a.order - b.order));

  return `<div id="sylRoot">
    <div class="segs" style="margin-top:0">
      <button class="seg ${syl.exam === 'nda' ? 'on' : ''}" data-sexam="nda">NDA</button>
      <button class="seg ${syl.exam === 'cet' ? 'on' : ''}" data-sexam="cet">MHT CET</button>
    </div>
    ${!all.length ? `<div class="card coming"><div class="ic">📚</div><h2>${syl.exam === 'nda' ? 'NDA' : 'MHT CET'} syllabus</h2>
        <p class="small" style="margin-top:8px;line-height:1.6">No chapters yet. Add them from your official syllabus
        (${syl.exam === 'nda' ? 'UPSC NDA notification' : 'MHT CET syllabus from the State CET Cell'}).
        The app does not pre-fill chapters, so your list is never wrong or outdated.<br>Tip: you can paste a whole list at once.</p></div>` : `
    <div class="card">
      <div class="ring-row">${ring(pctOf(all))}
        <div style="flex:1"><h3>Overall progress</h3><div class="big">${counts.completed}/${all.length}</div><p class="small">chapters completed</p></div></div>
      <div class="mini-stats">${Object.entries(STATUS).map(([k, v]) => `<div><b>${counts[k]}</b>${v}</div>`).join('')}</div>
    </div>
    <div class="card"><h3>Subject-wise progress</h3>
      ${groups.map(g => `<div class="subj-row tap" data-pick="${esc(g.subject)}" data-pcls="${g.cls}">
        <div class="subj-top"><span>${esc(g.subject)}${g.cls ? ' · ' + g.cls : ''}</span>
          <b>${g.items.filter(c => c.status === 'completed').length}/${g.items.length} · ${Math.round(pctOf(g.items))}%</b></div>
        <div class="bar"><i style="width:${pctOf(g.items)}%"></i></div></div>`).join('')}
    </div>
    <p class="section-title">Chapters</p>
    <div class="filters">
      <select id="fSubj"><option value="all">All subjects</option>
        ${SYL_SUBJECTS[syl.exam].map(s => `<option ${syl.subject === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      ${syl.exam === 'cet' ? `<select id="fCls" style="flex:0 0 110px"><option value="all">Class 11+12</option>
        ${['11', '12'].map(c => `<option value="${c}" ${syl.cls === c ? 'selected' : ''}>Class ${c}</option>`).join('')}</select>` : ''}
    </div>
    <div class="chips" style="margin:0 0 10px">${[['all', 'All'], ...Object.entries(STATUS)].map(([k, v]) =>
      `<button class="chip ${syl.status === k ? 'on' : ''}" data-fstatus="${k}">${v}</button>`).join('')}</div>
    <input class="search" id="sylSearch" type="search" placeholder="Search chapters…">
    <div id="sylList">${shown.length ? shown.map(c => `<div class="item" data-ch="${c.id}" data-search="${esc(c.name.toLowerCase())}">
        <div class="item-body"><div class="item-title">${esc(c.name)}</div><div class="item-meta">${esc(sylLabel(c))}</div></div>
        <span class="pill st-${c.status}">${STATUS[c.status]}</span></div>`).join('')
      : `<p class="empty">No chapters match these filters.</p>`}</div>
    <p class="empty" id="sylNoMatch" style="display:none">No matching chapters.</p>`}
    <div class="row">
      <button class="btn" data-go="sylAdd" style="flex:1">＋ Add chapters</button>
      <button class="btn ghost" data-go="more">Back</button>
    </div>
  </div>`;
};

binders.syllabus = () => {
  const root = document.getElementById('sylRoot');
  const $ = s => document.getElementById(s);
  if ($('fSubj')) $('fSubj').addEventListener('change', e => { syl.subject = e.target.value; rerender(); });
  if ($('fCls')) $('fCls').addEventListener('change', e => { syl.cls = e.target.value; rerender(); });
  if ($('sylSearch')) $('sylSearch').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    let n = 0;
    document.querySelectorAll('#sylList .item').forEach(el => { const ok = !q || el.dataset.search.includes(q); el.style.display = ok ? '' : 'none'; if (ok) n++; });
    $('sylNoMatch').style.display = n || !document.querySelector('#sylList .item') ? 'none' : '';
  });
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-sexam],[data-fstatus],[data-pick],[data-ch]');
    if (!t) return;
    const d = t.dataset;
    try {
      if (d.sexam) { syl = { exam: d.sexam, subject: 'all', cls: 'all', status: 'all' }; return go('syllabus'); }
      if (d.fstatus) { syl.status = d.fstatus; return rerender(); }
      if (d.pick) { syl.subject = d.pick; syl.cls = d.pcls || 'all'; syl.status = 'all'; return rerender(); }
      if (d.ch) return chapterMenu(d.ch);
    } catch (err) { console.error(err); toast('Error: ' + err.message, true); }
  });
};

async function chapterMenu(id) {
  const c = await DB.get('syllabus', id);
  if (!c) return;
  const res = await dialogForm({ title: c.name, message: `${sylLabel(c)} · now: ${STATUS[c.status]}`,
    buttons: [...Object.entries(STATUS).map(([k, v]) => ({ label: v, value: k, cls: k === c.status ? '' : 'ghost' })),
      { label: '✎ Rename', value: 'rename', cls: 'ghost' }, { label: 'Delete', value: 'delete', cls: 'danger' }],
    cancelText: 'Close' });
  if (!res) return;
  if (res.action === 'delete') {
    if (!(await ask({ title: 'Delete this chapter?', message: c.name, okText: 'Delete', danger: true }))) return;
    await DB.remove('syllabus', id); toast('Chapter deleted'); return rerender();
  }
  if (res.action === 'rename') {
    const all = await DB.getAll('syllabus');
    const r = await dialogForm({ title: 'Rename chapter', fields: [{ id: 'n', label: 'Chapter name', value: c.name }],
      validate: v => !v.n ? 'Enter a name.' : v.n.length > 100 ? 'Name is too long.' :
        all.some(x => x.id !== id && x.exam === c.exam && x.subject === c.subject && x.cls === c.cls && x.name.toLowerCase() === v.n.toLowerCase()) ? 'This chapter already exists.' : '' });
    if (!r) return;
    c.name = r.values.n;
  } else {
    c.status = res.action;
  }
  c.updatedAt = Date.now();
  await DB.put('syllabus', c);
  let msg = res.action === 'rename' ? 'Chapter renamed' : `Marked ${STATUS[c.status]}`;
  if (c.status === 'completed' && res.action === 'completed') {
    const added = await addRevisionTopic({ exam: c.exam, subject: c.subject, chapter: c.name, learnedDate: todayKey(), source: 'syllabus' });
    if (added) msg += ' · added to Revision 🔁';
  }
  toast(msg);
  rerender();
}

// ---------- Add chapters (one or many) ----------
views.sylAdd = async () => {
  const subj = syl.subject !== 'all' ? syl.subject : SYL_SUBJECTS[syl.exam][0];
  return `<p class="section-title">Add chapters</p>
  <div class="card"><form id="sylForm" novalidate>
    <label>Exam</label>
    <div class="segs">
      <button type="button" class="seg ${syl.exam === 'nda' ? 'on' : ''}" data-exam="nda">NDA</button>
      <button type="button" class="seg ${syl.exam === 'cet' ? 'on' : ''}" data-exam="cet">MHT CET</button>
    </div>
    <label for="aSubject">Subject</label>
    <select id="aSubject">${SYL_SUBJECTS[syl.exam].map(s => `<option ${s === subj ? 'selected' : ''}>${s}</option>`).join('')}</select>
    <div id="clsWrap" style="${syl.exam === 'cet' ? '' : 'display:none'}">
      <label for="aCls">Class</label>
      <select id="aCls"><option value="11" ${syl.cls === '12' ? '' : 'selected'}>Class 11</option><option value="12" ${syl.cls === '12' ? 'selected' : ''}>Class 12</option></select>
    </div>
    <label for="aList">Chapter names, one per line</label>
    <textarea id="aList" rows="9" placeholder="Copy chapter names from your official syllabus PDF and paste them here, one per line."></textarea>
    <p class="small" style="margin-top:6px">Numbering like "1." or "Unit 3 –" at the start is removed. Chapters already in the list are skipped.</p>
    <p class="form-error" id="aError"></p>
    <div class="row">
      <button type="submit" class="btn" style="flex:1">Add chapters</button>
      <button type="button" class="btn ghost" data-go="syllabus">Cancel</button>
    </div>
  </form></div>`;
};

binders.sylAdd = () => {
  const form = document.getElementById('sylForm');
  const $ = s => document.getElementById(s);
  let exam = syl.exam;
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-exam]');
    if (!b) return;
    exam = b.dataset.exam;
    form.querySelectorAll('[data-exam]').forEach(x => x.classList.toggle('on', x === b));
    $('aSubject').innerHTML = SYL_SUBJECTS[exam].map(s => `<option>${s}</option>`).join('');
    $('clsWrap').style.display = exam === 'cet' ? '' : 'none';
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const subject = $('aSubject').value, cls = exam === 'cet' ? $('aCls').value : '';
    const names = $('aList').value.split('\n')
      .map(s => s.replace(/^\s*((unit|chapter|ch\.?)\s*)?[\divxlc]+\s*[.):\-–]\s*/i, '').replace(/^[•\-*–]\s*/, '').trim())
      .filter(Boolean);
    if (!names.length) return ($('aError').textContent = 'Paste or type at least one chapter name.');
    if (names.some(n => n.length > 100)) return ($('aError').textContent = 'A chapter name is longer than 100 characters. Check the lines.');
    try {
      const all = await DB.getAll('syllabus');
      const same = all.filter(c => c.exam === exam && c.subject === subject && c.cls === cls);
      const existing = new Set(same.map(c => c.name.toLowerCase()));
      let order = same.reduce((m, c) => Math.max(m, c.order || 0), 0);
      let added = 0, skipped = 0;
      const now = Date.now();
      for (const name of names) {
        if (existing.has(name.toLowerCase())) { skipped++; continue; }
        existing.add(name.toLowerCase());
        await DB.put('syllabus', { id: DB.uid(), exam, cls, subject, name, status: 'not_started', order: ++order, createdAt: now, updatedAt: now });
        added++;
      }
      syl = { exam, subject, cls: cls || 'all', status: 'all' };
      toast(`${added} chapter${added === 1 ? '' : 's'} added${skipped ? `, ${skipped} duplicate${skipped > 1 ? 's' : ''} skipped` : ''}`);
      go('syllabus');
    } catch (ex) { $('aError').textContent = 'Could not save: ' + ex.message; }
  });
};

// ---------- NDA and MHT CET screens (bottom navigation) ----------
async function examHub(exam) {
  const today = todayKey();
  const exams = await getExams();
  const [tasks, revs, lecs, sylAll, formulas] = await Promise.all(['tasks', 'revisions', 'lectures', 'syllabus', 'formulas'].map(s => DB.getAll(s)));
  const chapters = sylAll.filter(c => c.exam === exam);
  const todayT = tasks.filter(t => t.exam === exam && t.date === today && !t.carriedTo);
  const revDue = revs.filter(r => r.exam === exam).reduce((a, r) => a + r.schedule.filter(s => !s.done && s.date <= today).length, 0);
  const lecP = lecs.filter(l => l.exam === exam).reduce((a, l) => a + lecPending(l), 0);
  const studied = tasks.filter(t => t.exam === exam).reduce((a, t) => a + (Number(t.actualMin) || 0), 0) +
    (await DB.getAll('studyLogs')).filter(l => l.exam === exam).reduce((a, l) => a + (Number(l.minutes) || 0), 0);
  const groups = sylGroups(chapters, exam);
  const fCount = formulas.filter(f => SUBJECTS[exam].includes(f.subject)).length;

  return `<div id="hubRoot">
    ${countdownCard(exam, exams[exam])}
    <div class="grid2">
      <div class="card"><h3>Today's tasks</h3><div class="big">${todayT.filter(t => t.done).length}/${todayT.length}</div><p class="small">completed</p></div>
      <div class="card"><h3>Revision due</h3><div class="big">${revDue}</div><p class="small">today/overdue</p></div>
      <div class="card"><h3>Lecture backlog</h3><div class="big">${lecP}</div><p class="small">pending</p></div>
      <div class="card"><h3>Total studied</h3><div class="big">${hm(studied)}</div><p class="small">all time</p></div>
    </div>
    <p class="section-title">Syllabus</p>
    <div class="card">
      ${chapters.length ? `<div class="ring-row" style="margin-bottom:8px">${ring(pctOf(chapters))}
          <div><div class="big">${chapters.filter(c => c.status === 'completed').length}/${chapters.length}</div><p class="small">chapters completed</p></div></div>
        ${groups.map(g => `<div class="subj-row"><div class="subj-top"><span>${esc(g.subject)}${g.cls ? ' · ' + g.cls : ''}</span>
          <b>${Math.round(pctOf(g.items))}%</b></div><div class="bar"><i style="width:${pctOf(g.items)}%"></i></div></div>`).join('')}`
        : `<p class="empty">No ${EXAM_LABEL[exam]} chapters added yet.</p>`}
    </div>
    <div class="hub-links">
      <button class="menu-item" data-hub="syllabus"><span class="ic">📚</span>Syllabus</button>
      <button class="menu-item" data-hub="task"><span class="ic">📅</span>Add ${EXAM_LABEL[exam]} task</button>
      <button class="menu-item" data-go="revision"><span class="ic">🔁</span>Revision</button>
      <button class="menu-item" data-go="formulas"><span class="ic">∑</span>Formulas (${fCount})</button>
    </div>
  </div>`;
}
views.nda = () => examHub('nda');
views.cet = () => examHub('cet');
const hubBinder = exam => () => {
  document.getElementById('hubRoot').addEventListener('click', e => {
    const b = e.target.closest('[data-hub]');
    if (!b) return;
    if (b.dataset.hub === 'syllabus') { syl = { exam, subject: 'all', cls: 'all', status: 'all' }; go('syllabus'); }
    if (b.dataset.hub === 'task') { plannerFilter = exam; plannerDate = todayKey(); go('taskForm', null); }
  });
};
binders.nda = hubBinder('nda');
binders.cet = hubBinder('cet');
