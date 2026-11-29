/* MISSION 2027 — Stage 3: Lecture Tracker
   Record in "lectures" store (one per batch + chapter):
   { id, batch, exam, subject, chapter, total, completed, defaultMin,
     log:[{ date, n, lectureMin, watchMin, notesMin }], revisionAdded, createdAt, updatedAt } */

const lecPending = l => Math.max(0, (Number(l.total) || 0) - (Number(l.completed) || 0));
const sumLog = (l, k) => (l.log || []).reduce((a, x) => a + (Number(x[k]) || 0), 0);

// When a chapter's lectures are all finished, add it to the Revision Tracker once
async function linkToRevision(l) {
  if (l.revisionAdded || lecPending(l) > 0 || !l.total) return false;
  const added = await addRevisionTopic({ exam: l.exam, subject: l.subject, chapter: l.chapter,
    learnedDate: todayKey(), source: 'lecture', lectureId: l.id });
  l.revisionAdded = true;
  await DB.put('lectures', l);
  return added;
}

// ---------- Lecture Tracker screen ----------
views.lectures = async () => {
  const list = await DB.getAll('lectures');
  const exams = await getExams();
  const perDay = Number(await DB.getSetting('lec_perDay', 0)) || 0;
  const today = todayKey();
  const total = list.reduce((a, l) => a + (Number(l.total) || 0), 0);
  const done = list.reduce((a, l) => a + (Number(l.completed) || 0), 0);
  const pending = total - done;
  const pendingMin = list.reduce((a, l) => a + lecPending(l) * (Number(l.defaultMin) || 0), 0);
  const weekAgo = addDays(today, -6);
  const last7 = list.reduce((a, l) => a + (l.log || []).filter(x => x.date >= weekAgo).reduce((b, x) => b + (Number(x.n) || 0), 0), 0);
  const avg = last7 / 7;
  const finishDate = perDay > 0 && pending > 0 ? addDays(today, Math.ceil(pending / perDay) - 1) : null;

  const examLines = ['nda', 'cet'].map(k => {
    const p = list.filter(l => l.exam === k).reduce((a, l) => a + lecPending(l), 0);
    if (!p) return '';
    const daysLeft = Math.max(1, Math.floor((examTime(exams[k]) - Date.now()) / 864e5));
    const need = p / daysLeft;
    const okSpeed = perDay > 0 ? perDay >= need : null;
    return `<p class="small" style="margin-top:6px"><b>${EXAM_LABEL[k]}:</b> ${p} pending · ${daysLeft} days to exam ·
      need <b>${need < 1 ? need.toFixed(2) : need.toFixed(1)}/day</b>
      ${okSpeed === null ? '' : okSpeed ? '<span class="ontrack">✓ on track</span>' : '<span class="offtrack">✗ too slow</span>'}</p>`;
  }).join('');

  const batches = {};
  list.forEach(l => (batches[l.batch] = batches[l.batch] || []).push(l));

  return `<div id="lecRoot">
    ${!list.length ? `<div class="card coming"><div class="ic">🎬</div><h2>Lecture Tracker</h2>
        <p class="empty" style="margin-top:6px">Add your coaching batch and chapters to track lectures and backlog.</p></div>` : `
    <div class="card">
      <h3>Backlog calculator</h3>
      <div class="ring-row">
        ${ring(total ? done / total * 100 : 0)}
        <div style="flex:1"><div class="big">${pending}</div>
          <p class="small">pending lectures · ${hm(pendingMin)} of video</p>
          <p class="small">${done}/${total} completed</p></div>
      </div>
      <p class="small" style="margin-top:10px">Your speed (last 7 days): <b>${avg.toFixed(1)} lectures/day</b></p>
      <div class="inline">
        <input id="perDay" type="number" inputmode="decimal" min="0.5" max="50" step="0.5" value="${perDay || ''}" placeholder="Lectures you can do per day">
        <button class="btn sm" data-perday="1">Calculate</button>
      </div>
      ${pending === 0 ? `<p class="small ontrack" style="margin-top:8px">🎉 No backlog. All lectures completed.</p>`
        : finishDate ? `<p style="margin-top:10px">Estimated finish: <b style="color:var(--accent)">${shortDate(finishDate)}</b>
            <span class="small">(${Math.ceil(pending / perDay)} days)</span></p>`
        : `<p class="small" style="margin-top:8px">Enter how many lectures you can watch per day to see your finish date.</p>`}
      ${examLines}
    </div>`}

    ${Object.keys(batches).sort().map(b => {
      const ls = batches[b].sort((x, y) => (x.subject + x.chapter).localeCompare(y.subject + y.chapter));
      const bp = ls.reduce((a, l) => a + lecPending(l), 0);
      return `<div class="lec-batch"><span>📁 ${esc(b)}</span><span class="small">${bp} pending</span></div>` + ls.map(l => {
        const pct = l.total ? l.completed / l.total * 100 : 0;
        const watch = sumLog(l, 'watchMin'), notes = sumLog(l, 'notesMin');
        return `<div class="lec">
          <div class="lec-top">
            <div style="flex:1;min-width:0">
              <div class="item-title">${esc(l.chapter)}</div>
              <div class="item-meta"><span class="tag ${l.exam}">${EXAM_LABEL[l.exam]}</span> ${esc(l.subject)} · ${l.defaultMin} min/lecture</div>
              <div class="lec-nums"><b>${l.completed}</b>/${l.total} done · ${lecPending(l)} pending · ${Math.round(pct)}%</div>
            </div>
            <button class="plus" data-plus="${l.id}" ${lecPending(l) ? '' : 'disabled'}>＋1</button>
            <button class="icon-btn" data-edit="${l.id}" aria-label="Edit">✎</button>
          </div>
          <div class="bar"><i style="width:${pct}%"></i></div>
          ${watch || notes ? `<p class="small" style="margin-top:6px">Watched ${hm(watch)} · Notes ${hm(notes)}</p>` : ''}
          ${!lecPending(l) ? `<p class="small ontrack" style="margin-top:6px">✓ Chapter complete${l.revisionAdded ? ' · in Revision Tracker' : ''}</p>` : ''}
        </div>`;
      }).join('');
    }).join('')}

    <div class="row">
      <button class="btn" data-go="lecForm" style="flex:1">＋ Add chapter</button>
      <button class="btn ghost" data-go="more">Back</button>
    </div>
  </div>`;
};

binders.lectures = () => {
  document.getElementById('lecRoot').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.perday) {
        const v = Number(document.getElementById('perDay').value);
        if (!v || v < 0.5 || v > 50) return toast('Enter a number between 0.5 and 50', true);
        await DB.setSetting('lec_perDay', v);
        toast('Saved'); return rerender();
      }
      if (b.dataset.edit) return go('lecForm', b.dataset.edit);
      if (b.dataset.plus) return logLecture(b.dataset.plus);
    } catch (err) { console.error(err); toast('Error: ' + err.message, true); }
  });
};

async function logLecture(id) {
  const l = await DB.get('lectures', id);
  if (!l) return;
  const left = lecPending(l);
  const res = await dialogForm({ title: 'Lecture watched 🎬', message: `${l.chapter} · ${left} pending`,
    fields: [
      { id: 'n', label: 'Number of lectures', type: 'number', value: 1, min: 1, max: left },
      { id: 'len', label: 'Length of each lecture (minutes)', type: 'number', value: l.defaultMin, min: 1, max: 600 },
      { id: 'watch', label: 'Actual watching time (minutes, optional)', type: 'number', value: '', min: 0, max: 1440 },
      { id: 'notes', label: 'Note-making time (minutes, optional)', type: 'number', value: '', min: 0, max: 1440 }],
    validate: v => {
      if (!Number.isInteger(v.n) || v.n < 1) return 'Number of lectures must be at least 1.';
      if (v.n > left) return `Only ${left} lecture${left > 1 ? 's are' : ' is'} pending in this chapter.`;
      if (!v.len || v.len < 1 || v.len > 600) return 'Lecture length must be 1–600 minutes.';
      if ((v.watch ?? 0) < 0 || (v.watch ?? 0) > 1440 || (v.notes ?? 0) < 0 || (v.notes ?? 0) > 1440) return 'Times must be 0–1440 minutes.';
    } });
  if (!res) return;
  const v = res.values;
  l.log = l.log || [];
  l.log.push({ date: todayKey(), n: v.n, lectureMin: v.len, watchMin: v.watch || 0, notesMin: v.notes || 0 });
  l.completed = (Number(l.completed) || 0) + v.n;
  l.updatedAt = Date.now();
  await DB.put('lectures', l);
  // Watching + notes time also counts as focused study time on the dashboard
  const studied = (v.watch || 0) + (v.notes || 0);
  if (studied) await DB.put('studyLogs', { id: DB.uid(), date: todayKey(), minutes: studied, source: 'lecture', lectureId: l.id,
    exam: l.exam, subject: l.subject, createdAt: Date.now() });
  const linked = await linkToRevision(l);
  toast(linked ? 'Chapter complete! Added to Revision Tracker 🔁' : `${v.n} lecture${v.n > 1 ? 's' : ''} logged`);
  rerender();
}

// ---------- Add / edit chapter ----------
views.lecForm = async id => {
  const all = await DB.getAll('lectures');
  const l = id ? all.find(x => x.id === id) : null;
  if (id && !l) throw new Error('This chapter no longer exists.');
  const last = [...all].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
  const t = l || { batch: last ? last.batch : '', exam: last ? last.exam : 'nda', subject: '', chapter: '', total: '', completed: 0, defaultMin: last ? last.defaultMin : 60 };
  const batches = [...new Set(all.map(x => x.batch))];
  return `<p class="section-title">${l ? 'Edit chapter' : 'Add lecture chapter'}</p>
  <div class="card"><form id="lecForm" novalidate>
    <label for="lBatch">Batch / course name</label>
    <input id="lBatch" list="lBatches" value="${esc(t.batch)}" placeholder="e.g. NDA Batch 2027" maxlength="60" autocomplete="off">
    <datalist id="lBatches">${batches.map(b => `<option value="${esc(b)}">`).join('')}</datalist>
    <label>Exam</label>
    <div class="segs">
      <button type="button" class="seg ${t.exam === 'nda' ? 'on' : ''}" data-exam="nda">NDA</button>
      <button type="button" class="seg ${t.exam === 'cet' ? 'on' : ''}" data-exam="cet">MHT CET</button>
    </div>
    <label for="lSubject">Subject</label>
    <select id="lSubject">${SUBJECTS[t.exam].map(v => `<option ${v === t.subject ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
    <label for="lChapter">Chapter</label>
    <input id="lChapter" list="lChapters" value="${esc(t.chapter)}" placeholder="e.g. Laws of Motion" maxlength="100" autocomplete="off">
    <datalist id="lChapters"></datalist>
    <div class="grid2">
      <div><label for="lTotal">Total lectures</label><input id="lTotal" type="number" inputmode="numeric" min="1" max="1000" value="${t.total}"></div>
      <div><label for="lDone">Completed</label><input id="lDone" type="number" inputmode="numeric" min="0" max="1000" value="${t.completed}"></div>
    </div>
    <p class="small" id="lPending" style="margin-top:6px"></p>
    <label for="lMin">Usual lecture length (minutes)</label>
    <input id="lMin" type="number" inputmode="numeric" min="1" max="600" value="${t.defaultMin}">
    <p class="form-error" id="lError"></p>
    <div class="row">
      <button type="submit" class="btn" style="flex:1">${l ? 'Save changes' : 'Add chapter'}</button>
      <button type="button" class="btn ghost" data-go="lectures">Cancel</button>
    </div>
    ${l ? `<div class="row"><button type="button" class="btn danger" id="lDelete" style="flex:1">Delete chapter</button></div>` : ''}
  </form></div>`;
};

binders.lecForm = id => {
  const form = document.getElementById('lecForm');
  const $ = s => document.getElementById(s);
  let exam = form.querySelector('.seg.on').dataset.exam;
  const fill = async () => {
    $('lChapters').innerHTML = (await chapterSuggestions(exam, $('lSubject').value)).map(n => `<option value="${esc(n)}">`).join('');
  };
  const showPending = () => {
    const t = Number($('lTotal').value), d = Number($('lDone').value) || 0;
    $('lPending').textContent = t ? `Pending: ${Math.max(0, t - d)} lectures` : '';
  };
  fill(); showPending();
  $('lSubject').addEventListener('change', fill);
  $('lTotal').addEventListener('input', showPending);
  $('lDone').addEventListener('input', showPending);
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-exam]');
    if (!b) return;
    exam = b.dataset.exam;
    form.querySelectorAll('[data-exam]').forEach(x => x.classList.toggle('on', x === b));
    $('lSubject').innerHTML = SUBJECTS[exam].map(v => `<option>${esc(v)}</option>`).join('');
    fill();
  });
  if ($('lDelete')) $('lDelete').addEventListener('click', async () => {
    if (!(await ask({ title: 'Delete this chapter?', message: 'Its lecture log will be removed. Revision topics stay.', okText: 'Delete', danger: true }))) return;
    await DB.remove('lectures', id); toast('Chapter deleted'); go('lectures');
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = m => { $('lError').textContent = m; };
    const batch = $('lBatch').value.trim(), chapter = $('lChapter').value.trim();
    const total = Number($('lTotal').value), completed = Number($('lDone').value || 0), min = Number($('lMin').value);
    if (!batch) return err('Enter a batch or course name.');
    if (!chapter) return err('Enter the chapter name.');
    if (!Number.isInteger(total) || total < 1 || total > 1000) return err('Total lectures must be a whole number from 1 to 1000.');
    if (!Number.isInteger(completed) || completed < 0) return err('Completed must be 0 or more.');
    if (completed > total) return err('Completed cannot be more than total lectures.');
    if (!min || min < 1 || min > 600) return err('Lecture length must be 1–600 minutes.');
    try {
      const all = await DB.getAll('lectures');
      const subject = $('lSubject').value;
      const key = x => [x.batch.toLowerCase(), x.exam, x.subject, x.chapter.toLowerCase()].join('|');
      const now = Date.now();
      const old = id ? all.find(x => x.id === id) : null;
      const l = { ...(old || { log: [], revisionAdded: false, createdAt: now }), id: old ? old.id : DB.uid(),
        batch, exam, subject, chapter, total, completed, defaultMin: Math.round(min), updatedAt: now };
      if (all.some(x => x.id !== l.id && key(x) === key(l))) return err('This chapter already exists in this batch.');
      await DB.put('lectures', l);
      const linked = await linkToRevision(l);
      toast(linked ? 'Saved. Chapter added to Revision Tracker 🔁' : (old ? 'Chapter updated' : 'Chapter added'));
      go('lectures');
    } catch (ex) { err('Could not save: ' + ex.message); }
  });
};
