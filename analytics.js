/* MISSION 2027 — Stage 5: Analytics
   Charts are drawn with plain HTML/CSS (no internet needed). Tap any bar to see its exact value. */

let anRange = 7;
const C_PLAN = '#3a5272', C_ACT = '#27D5BD', C_ALT = '#44B9E8';

// data: [{label, vals:[...], tip}]  colors: one per value
function barChart(data, colors, showEvery = 1) {
  const max = Math.max(1, ...data.flatMap(d => d.vals));
  return `<div class="chart">
    <div class="bc">${data.map(d => `<div class="bc-col" data-tip="${esc(d.tip)}">
      ${d.vals.map((v, i) => `<i style="height:${v / max * 100}%;background:${colors[i]}"></i>`).join('')}</div>`).join('')}</div>
    <div class="bc-labels">${data.map((d, i) => `<span>${i % showEvery === 0 ? esc(d.label) : ''}</span>`).join('')}</div>
    <p class="chart-tip">Tap a bar for details</p></div>`;
}
const legend = items => `<div class="legend" style="margin-top:6px">${items.map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')}</div>`;

views.analytics = async () => {
  const today = todayKey();
  const [tasks, logs, lecs, revs, syl] = await Promise.all(['tasks', 'studyLogs', 'lectures', 'revisions', 'syllabus'].map(s => DB.getAll(s)));
  const hd = await habitData();

  // Study minutes per day (planned from tasks; actual from tasks + lecture logs)
  const day = new Map();
  const at = k => { if (!day.has(k)) day.set(k, { p: 0, a: 0 }); return day.get(k); };
  tasks.forEach(t => { if (!t.carriedTo) at(t.date).p += Number(t.plannedMin) || 0; at(t.date).a += Number(t.actualMin) || 0; });
  logs.forEach(l => { at(l.date).a += Number(l.minutes) || 0; });
  const actualBetween = (a, b) => [...day].filter(([k]) => k >= a && k <= b).reduce((s, [, v]) => s + v.a, 0);
  const plannedBetween = (a, b) => [...day].filter(([k]) => k >= a && k <= b).reduce((s, [, v]) => s + v.p, 0);
  const totalAll = [...day.values()].reduce((s, v) => s + v.a, 0);
  const rStart = addDays(today, -(anRange - 1));
  const hasStudy = totalAll > 0 || tasks.length > 0;

  // Daily chart
  const daily = [];
  for (let k = rStart; k <= today; k = addDays(k, 1)) {
    const v = day.get(k) || { p: 0, a: 0 };
    daily.push({ label: anRange <= 7 ? shortDate(k).split(',')[0] : k.slice(8), vals: [v.p / 60, v.a / 60],
      tip: `${shortDate(k)}: studied ${hm(v.a)} · planned ${hm(v.p)}` });
  }
  // Weekly (last 8 weeks, Mon–Sun)
  const thisMon = addDays(today, -weekday(today));
  const weekly = [];
  for (let w = 7; w >= 0; w--) {
    const s = addDays(thisMon, -7 * w), e = addDays(s, 6);
    const a = actualBetween(s, e < today ? e : today);
    weekly.push({ label: s.slice(8) + '/' + s.slice(5, 7), vals: [a / 60], tip: `Week of ${shortDate(s)}: ${hm(a)} studied` });
  }
  // Monthly (last 6 months)
  const monthly = [];
  for (let m = 5; m >= 0; m--) {
    const d = new Date(today + 'T12:00:00+05:30'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - m);
    const s = d.toISOString().slice(0, 10), e2 = new Date(d); e2.setUTCMonth(e2.getUTCMonth() + 1); e2.setUTCDate(0);
    const a = actualBetween(s, e2.toISOString().slice(0, 10));
    const name = d.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' });
    monthly.push({ label: name, vals: [a / 60], tip: `${name}: ${hm(a)} studied` });
  }

  // Subject-wise study time in the selected range
  const subjMin = {};
  const addS = (ex, s, m, d) => { if (d < rStart || d > today || !m) return; const k = `${EXAM_LABEL[ex] || ''} · ${s}`; subjMin[k] = (subjMin[k] || 0) + m; };
  tasks.forEach(t => addS(t.exam, t.subject, Number(t.actualMin) || 0, t.date));
  logs.forEach(l => addS(l.exam, l.subject || 'Lectures', Number(l.minutes) || 0, l.date));
  const subjList = Object.entries(subjMin).sort((a, b) => b[1] - a[1]);
  const subjMax = Math.max(1, ...subjList.map(s => s[1]));

  // Exam-wise
  const examRow = ex => {
    const ch = syl.filter(c => c.exam === ex);
    const lt = lecs.filter(l => l.exam === ex), lTot = lt.reduce((a, l) => a + (+l.total || 0), 0), lDone = lt.reduce((a, l) => a + (+l.completed || 0), 0);
    const mins = tasks.filter(t => t.exam === ex).reduce((a, t) => a + (+t.actualMin || 0), 0) + logs.filter(l => l.exam === ex).reduce((a, l) => a + (+l.minutes || 0), 0);
    return { syl: ch.length ? pctOf(ch) : null, lec: lTot ? lDone / lTot * 100 : null, mins, chapters: ch.length };
  };
  const ex = { nda: examRow('nda'), cet: examRow('cet') };

  // Syllabus by subject (both exams)
  const sylGroupsAll = ['nda', 'cet'].flatMap(e => sylGroups(syl.filter(c => c.exam === e), e).map(g => ({ ...g, exam: e })));

  // Lectures
  const lTot = lecs.reduce((a, l) => a + (+l.total || 0), 0), lDone = lecs.reduce((a, l) => a + (+l.completed || 0), 0);
  const batches = {};
  lecs.forEach(l => { const b = batches[l.batch] = batches[l.batch] || { t: 0, d: 0 }; b.t += +l.total || 0; b.d += +l.completed || 0; });

  // Revisions
  const allRev = revs.flatMap(r => r.schedule);
  const dueSoFar = allRev.filter(s => s.date <= today), revDone = dueSoFar.filter(s => s.done);
  const onTime = revDone.filter(s => s.doneDate <= s.date).length;
  const conf = { weak: 0, okay: 0, strong: 0 };
  allRev.forEach(s => { if (s.done && conf[s.confidence] !== undefined) conf[s.confidence]++; });

  // Habits in range
  const habitBars = [];
  for (let k = rStart; k <= today; k = addDays(k, 1)) {
    const p = hd.dayPct(k);
    habitBars.push({ label: anRange <= 7 ? shortDate(k).split(',')[0] : k.slice(8), vals: [p || 0], tip: `${shortDate(k)}: ${p === null ? 'no habits set' : Math.round(p) + '% habits done'}` });
  }
  const habitAvg = avgPct(hd.dayPct, rStart, today);
  const P = plannedBetween(rStart, today), A = actualBetween(rStart, today);
  const every = anRange <= 7 ? 1 : anRange <= 30 ? 5 : 15;
  const rangeBtn = (n, t) => `<button class="seg ${anRange === n ? 'on' : ''}" data-range="${n}">${t}</button>`;

  return `<div id="anRoot">
    <div class="kpis">
      <div class="kpi"><b>${hm(totalAll)}</b><span>Total focused study</span></div>
      <div class="kpi"><b>${hm(actualBetween(today, today))}</b><span>Today</span></div>
      <div class="kpi"><b>${hm(actualBetween(thisMon, today))}</b><span>This week (Mon–today)</span></div>
      <div class="kpi"><b>${hm(actualBetween(today.slice(0, 8) + '01', today))}</b><span>This month</span></div>
    </div>
    <div class="segs">${rangeBtn(7, '7 days')}${rangeBtn(30, '30 days')}${rangeBtn(90, '90 days')}</div>

    <div class="card"><h3>Daily study hours · planned vs actual</h3>
      ${hasStudy ? `${legend([['Planned', C_PLAN], ['Studied', C_ACT]])}${barChart(daily, [C_PLAN, C_ACT], every)}
        <p class="small">In this period: studied <b>${hm(A)}</b> of <b>${hm(P)}</b> planned
        ${P ? `· <b style="color:${A >= P ? 'var(--accent)' : 'var(--warn)'}">${Math.round(A / P * 100)}%</b>` : ''} · daily average ${hm(A / anRange)}</p>`
        : `<p class="empty">No study data yet. Add tasks in the Planner and record actual time.</p>`}
    </div>
    ${hasStudy ? `<div class="card"><h3>Weekly study hours · last 8 weeks</h3>${barChart(weekly, [C_ALT])}</div>
    <div class="card"><h3>Monthly study hours · last 6 months</h3>${barChart(monthly, [C_ACT])}</div>` : ''}

    <div class="card"><h3>Study time by subject · last ${anRange} days</h3>
      ${subjList.length ? subjList.map(([k, m]) => `<div class="subj-row"><div class="subj-top"><span>${esc(k)}</span><b>${hm(m)}</b></div>
        <div class="bar"><i style="width:${m / subjMax * 100}%"></i></div></div>`).join('') : `<p class="empty">No study time logged in this period.</p>`}
    </div>

    <div class="card"><h3>Exam-wise progress</h3>
      <div class="cmp"><span class="h"></span><span class="h">NDA</span><span class="h">MHT CET</span>
        <span>Syllabus completed</span><b>${pctTxt(ex.nda.syl)}</b><b>${pctTxt(ex.cet.syl)}</b>
        <span>Chapters tracked</span><b>${ex.nda.chapters}</b><b>${ex.cet.chapters}</b>
        <span>Lectures completed</span><b>${pctTxt(ex.nda.lec)}</b><b>${pctTxt(ex.cet.lec)}</b>
        <span>Total study time</span><b>${hm(ex.nda.mins)}</b><b>${hm(ex.cet.mins)}</b></div>
    </div>

    <div class="card"><h3>Subject-wise syllabus progress</h3>
      ${sylGroupsAll.length ? sylGroupsAll.map(g => `<div class="subj-row"><div class="subj-top"><span>${EXAM_LABEL[g.exam]} · ${esc(g.subject)}${g.cls ? ' ' + g.cls : ''}</span>
        <b>${Math.round(pctOf(g.items))}%</b></div><div class="bar"><i style="width:${pctOf(g.items)}%"></i></div></div>`).join('')
        : `<p class="empty">No syllabus chapters added yet.</p>`}
    </div>

    <div class="card"><h3>Lecture completion</h3>
      ${lTot ? `<div class="ring-row">${ring(lDone / lTot * 100)}<div><div class="big">${lDone}/${lTot}</div><p class="small">${lTot - lDone} pending</p></div></div>
        ${Object.entries(batches).map(([b, v]) => `<div class="subj-row" style="margin-top:10px"><div class="subj-top"><span>${esc(b)}</span><b>${v.d}/${v.t}</b></div>
          <div class="bar"><i style="width:${v.t ? v.d / v.t * 100 : 0}%"></i></div></div>`).join('')}`
        : `<p class="empty">No lectures tracked yet.</p>`}
    </div>

    <div class="card"><h3>Revision completion</h3>
      ${dueSoFar.length ? `<div class="ring-row">${ring(revDone.length / dueSoFar.length * 100)}
          <div><div class="big">${revDone.length}/${dueSoFar.length}</div><p class="small">revisions done of those due so far</p>
          <p class="small">${revDone.length ? Math.round(onTime / revDone.length * 100) : 0}% done on time</p></div></div>
        <p class="small" style="margin-top:10px">Confidence: 😟 Weak ${conf.weak} · 😐 Okay ${conf.okay} · 😎 Strong ${conf.strong}</p>`
        : `<p class="empty">${revs.length ? 'No revisions have been due yet.' : 'No revision topics yet.'}</p>`}
    </div>

    <div class="card"><h3>Habit consistency · last ${anRange} days</h3>
      ${habitAvg === null ? `<p class="empty">No habit data yet.</p>` :
        `${barChart(habitBars, [C_ACT], every)}<p class="small">Average: <b>${Math.round(habitAvg)}%</b> · current streak ${habitStreaks(hd.dayPct, hd.first).cur} days</p>`}
    </div>
    <div class="row"><button class="btn ghost" data-go="more" style="flex:1">Back</button></div>
  </div>`;
};

binders.analytics = () => {
  document.getElementById('anRoot').addEventListener('click', e => {
    const r = e.target.closest('[data-range]');
    if (r) { anRange = Number(r.dataset.range); return rerender(); }
    const col = e.target.closest('.bc-col');
    if (col) {
      const chart = col.closest('.chart');
      chart.querySelectorAll('.bc-col.sel').forEach(x => x.classList.remove('sel'));
      col.classList.add('sel');
      chart.querySelector('.chart-tip').textContent = col.dataset.tip;
    }
  });
};
