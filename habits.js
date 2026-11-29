/* MISSION 2027 — Stage 5: Consistency Tracker
   "habits" store:    { id, name, order, createdDate, archivedDate|null, createdAt }
   "habitLogs" store: { id:'YYYY-MM-DD|habitId', date, habitId, done }
   Removing a habit only archives it, so past records are never lost.
   A day counts towards the streak when at least HABIT_GOAL % of habits are done. */

const DEFAULT_HABITS = ['Wake up at 5 AM', 'Complete planned lectures', 'Revise previous topics', 'Practice Mathematics',
  'Practice English', 'Read current affairs', 'Exercise', 'Avoid gaming', 'Avoid unnecessary social media', 'Sleep at 10 PM'];
const HABIT_GOAL = 80;
let habitDate = null;

async function ensureHabits() {
  if (await DB.getSetting('habits_seeded', false)) return;
  if (!(await DB.getAll('habits')).length) {
    const d = todayKey(), now = Date.now();
    for (let i = 0; i < DEFAULT_HABITS.length; i++)
      await DB.put('habits', { id: DB.uid(), name: DEFAULT_HABITS[i], order: i, createdDate: d, archivedDate: null, createdAt: now + i });
  }
  await DB.setSetting('habits_seeded', true);
}

const activeOn = (h, date) => h.createdDate <= date && (!h.archivedDate || h.archivedDate > date);

// Everything needed to calculate habit statistics
async function habitData() {
  await ensureHabits();
  const [habits, logs] = await Promise.all([DB.getAll('habits'), DB.getAll('habitLogs')]);
  const done = new Set(logs.filter(l => l.done).map(l => l.id));
  const dayPct = date => {
    const act = habits.filter(h => activeOn(h, date));
    if (!act.length) return null; // no habits existed that day
    return act.filter(h => done.has(date + '|' + h.id)).length / act.length * 100;
  };
  const first = habits.reduce((m, h) => (h.createdDate < m ? h.createdDate : m), todayKey());
  return { habits, done, dayPct, first };
}

function habitStreaks(dayPct, first) {
  const today = todayKey();
  const ok = d => { const p = dayPct(d); return p !== null && p >= HABIT_GOAL; };
  let cur = 0, d = ok(today) ? today : addDays(today, -1);
  while (d >= first && ok(d)) { cur++; d = addDays(d, -1); }
  let best = 0, run = 0;
  for (let k = first; k <= today; k = addDays(k, 1)) { run = ok(k) ? run + 1 : 0; best = Math.max(best, run); }
  return { cur, best };
}

function avgPct(dayPct, from, to) {
  const v = [];
  for (let k = from; k <= to; k = addDays(k, 1)) { const p = dayPct(k); if (p !== null) v.push(p); }
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
const pctTxt = p => p === null ? '–' : Math.round(p) + '%';
const level = p => p === null ? 'l0' : p === 0 ? 'l1' : p < 50 ? 'l2' : p < HABIT_GOAL ? 'l3' : 'l4';
const weekday = key => (new Date(key + 'T12:00:00+05:30').getUTCDay() + 6) % 7; // Monday = 0

views.habits = async () => {
  const today = todayKey();
  if (!habitDate || habitDate > today) habitDate = today;
  const { habits, done, dayPct, first } = await habitData();
  const act = habits.filter(h => activeOn(h, habitDate)).sort((a, b) => a.order - b.order);
  const pct = dayPct(habitDate);
  const { cur, best } = habitStreaks(dayPct, first);
  const week = avgPct(dayPct, addDays(today, -6), today);
  const monthStart = today.slice(0, 8) + '01';
  const month = avgPct(dayPct, monthStart, today);

  // Heatmap: last 18 weeks, Monday-first columns
  const start = addDays(addDays(today, -17 * 7), -weekday(addDays(today, -17 * 7)));
  const cells = [];
  for (let k = start, i = 0; i < 18 * 7; k = addDays(k, 1), i++)
    cells.push(k > today ? `<i class="fut"></i>` : `<i class="${level(dayPct(k))} ${k === habitDate ? 'sel' : ''}" data-hday="${k}" title="${k}"></i>`);

  // Last 6 months
  const months = [];
  for (let m = 0; m < 6; m++) {
    const d = new Date(today + 'T12:00:00+05:30'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - m);
    const ms = d.toISOString().slice(0, 8) + '01';
    const e = new Date(d); e.setUTCMonth(e.getUTCMonth() + 1); e.setUTCDate(0);
    const me = e.toISOString().slice(0, 10) < today ? e.toISOString().slice(0, 10) : today;
    if (me < first) break;
    months.push({ label: d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }), p: avgPct(dayPct, ms < first ? first : ms, me) });
  }

  // Per-habit history (last 30 days)
  const hist = habits.filter(h => !h.archivedDate).sort((a, b) => a.order - b.order).map(h => {
    let days = 0, hit = 0, streak = 0, dots = '';
    for (let i = 29; i >= 0; i--) {
      const k = addDays(today, -i);
      if (!activeOn(h, k)) { if (i < 14) dots += '<i class="na"></i>'; continue; }
      const on = done.has(k + '|' + h.id);
      days++; if (on) hit++;
      if (i < 14) dots += `<i class="${on ? 'on' : ''}"></i>`;
    }
    for (let k = done.has(today + '|' + h.id) ? today : addDays(today, -1); activeOn(h, k) && done.has(k + '|' + h.id); k = addDays(k, -1)) streak++;
    return { h, p: days ? hit / days * 100 : null, streak, dots };
  });

  return `<div id="habitRoot">
    <div class="datebar">
      <button class="icon-btn" data-hstep="-1" aria-label="Previous day">‹</button>
      <div class="datebar-mid"><b>${habitDate === today ? 'Today' : shortDate(habitDate)}</b>
        <span class="small">${habitDate === today ? shortDate(today) : 'Editing a past day'}</span></div>
      <button class="icon-btn" data-hstep="1" ${habitDate >= today ? 'disabled style="opacity:.3"' : ''} aria-label="Next day">›</button>
    </div>
    <div class="card ring-row">${ring(pct || 0)}
      <div style="flex:1"><h3>Daily discipline</h3>
        ${act.length ? `<div class="big">${act.filter(h => done.has(habitDate + '|' + h.id)).length}/${act.length}</div>
          <p class="small">${pct >= HABIT_GOAL ? '✅ Day counted for streak' : `Reach ${HABIT_GOAL}% to keep the streak`}</p>`
          : `<p class="empty">No habits were set up on this day.</p>`}</div></div>
    ${act.map(h => { const on = done.has(habitDate + '|' + h.id);
      return `<button class="habit ${on ? 'done' : ''}" data-habit="${h.id}"><span class="chk">${on ? '✓' : ''}</span><span class="hn">${esc(h.name)}</span></button>`; }).join('')}

    <p class="section-title">Statistics</p>
    <div class="kpis">
      <div class="kpi"><b>${cur}🔥</b><span>Current streak</span></div>
      <div class="kpi"><b>${best}🏆</b><span>Best streak</span></div>
      <div class="kpi"><b>${pctTxt(week)}</b><span>Last 7 days</span></div>
      <div class="kpi"><b>${pctTxt(month)}</b><span>This month</span></div>
    </div>
    <div class="card" style="margin-top:12px"><h3>Calendar heatmap · last 18 weeks</h3>
      <div class="heat">${cells.join('')}</div>
      <div class="heat-legend">No data <i style="background:#162335"></i><i style="background:#2b3c52"></i><i style="background:rgba(39,213,189,.3)"></i><i style="background:rgba(39,213,189,.6)"></i><i style="background:var(--accent)"></i> ${HABIT_GOAL}%+</div>
      <p class="small" style="margin-top:4px">Tap a square to see or edit that day.</p>
    </div>
    <div class="card"><h3>Monthly statistics</h3>
      ${months.map(m => `<div class="subj-row"><div class="subj-top"><span>${m.label}</span><b>${pctTxt(m.p)}</b></div>
        <div class="bar"><i style="width:${m.p || 0}%"></i></div></div>`).join('')}
    </div>
    <p class="section-title">Habit history · last 30 days</p>
    ${hist.map(x => `<div class="item" data-hedit="${x.h.id}"><div class="item-body">
        <div class="subj-top"><span class="item-title">${esc(x.h.name)}</span><b>${pctTxt(x.p)}</b></div>
        <div class="item-meta">${x.streak ? `🔥 ${x.streak}-day streak` : 'No current streak'} · last 14 days:</div>
        <div class="dots">${x.dots}</div></div></div>`).join('')}
    <p class="small" style="margin:4px 0 0">Tap a habit above to rename or remove it.</p>
    <div class="row">
      <button class="btn" data-hadd="1" style="flex:1">＋ Add habit</button>
      <button class="btn ghost" data-go="more">Back</button>
    </div>
  </div>`;
};

binders.habits = () => {
  document.getElementById('habitRoot').addEventListener('click', async e => {
    const t = e.target.closest('[data-hstep],[data-habit],[data-hday],[data-hadd],[data-hedit]');
    if (!t) return;
    const d = t.dataset;
    try {
      if (d.hstep) { const n = addDays(habitDate, Number(d.hstep)); if (n <= todayKey()) { habitDate = n; rerender(); } return; }
      if (d.hday) { habitDate = d.hday; return go('habits'); }
      if (d.habit) {
        const id = habitDate + '|' + d.habit;
        const log = await DB.get('habitLogs', id);
        await DB.put('habitLogs', { id, date: habitDate, habitId: d.habit, done: !(log && log.done) });
        return rerender();
      }
      if (d.hadd) {
        const all = await DB.getAll('habits');
        const r = await dialogForm({ title: 'New habit', fields: [{ id: 'n', label: 'Habit', placeholder: 'e.g. Solve 20 MCQs' }],
          validate: v => !v.n ? 'Enter a habit.' : v.n.length > 60 ? 'Keep it under 60 characters.' :
            all.some(h => !h.archivedDate && h.name.toLowerCase() === v.n.toLowerCase()) ? 'This habit already exists.' : '' });
        if (!r) return;
        await DB.put('habits', { id: DB.uid(), name: r.values.n, order: all.length, createdDate: habitDate < todayKey() ? habitDate : todayKey(),
          archivedDate: null, createdAt: Date.now() });
        toast('Habit added'); return rerender();
      }
      if (d.hedit) {
        const h = await DB.get('habits', d.hedit);
        const r = await dialogForm({ title: h.name, fields: [{ id: 'n', label: 'Rename', value: h.name }],
          buttons: [{ label: 'Save name', value: 'save' }, { label: 'Remove habit', value: 'remove', cls: 'danger' }],
          validate: (v, a) => a === 'save' && (!v.n || v.n.length > 60) ? 'Enter a name up to 60 characters.' : '' });
        if (!r) return;
        if (r.action === 'remove') {
          if (!(await ask({ title: 'Remove this habit?', message: 'It will stop appearing from today. Its past records are kept in your statistics.', okText: 'Remove', danger: true }))) return;
          h.archivedDate = todayKey();
        } else h.name = r.values.n;
        await DB.put('habits', h);
        toast(r.action === 'remove' ? 'Habit removed (history kept)' : 'Habit renamed'); return rerender();
      }
    } catch (err) { console.error(err); toast('Error: ' + err.message, true); }
  });
};
