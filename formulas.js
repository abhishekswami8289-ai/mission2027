/* MISSION 2027 — Stage 4: Formula Vault
   Record in "formulas" store:
   { id, subject, chapter, title, formula, explanation, example, notes, fav, createdAt, updatedAt }

   Formula writing (works offline, no internet needed):
     x^2  or  x^{n+1}  -> superscript       a_1  or  a_{n}  -> subscript
     {a+b}/{c}         -> stacked fraction  sqrt(x) -> √(x)   Symbols from the symbol bar. */

const F_SUBJECTS = ['Mathematics', 'Physics', 'Chemistry', 'General Science', 'Other'];
const SYMBOLS = ['²', '³', '√', 'π', 'θ', 'α', 'β', 'γ', 'λ', 'μ', 'ω', 'Δ', 'Σ', '∫', '∞', '±', '×', '÷', '≤', '≥', '≠', '≈', '→', '⇌', '°', '∝', 'Ω', 'ρ', 'ε', 'φ'];
let fx = { subject: 'all', fav: false };

// Turns formula text into safe HTML with superscripts, subscripts and fractions
function renderFormula(src) {
  let h = esc(src).replace(/sqrt/g, '√');
  // fractions {a}/{b} (repeat to allow nesting inside sup/sub)
  for (let i = 0; i < 3; i++) h = h.replace(/\{([^{}]*)\}\/\{([^{}]*)\}/g, '<span class="frac"><span>$1</span><span>$2</span></span>');
  h = h.replace(/\^\{([^{}]*)\}/g, '<sup>$1</sup>').replace(/_\{([^{}]*)\}/g, '<sub>$1</sub>')
       .replace(/\^(-?[\w.+]+?)(?=$|[\s)\],=+*/<>-]|&)/g, '<sup>$1</sup>').replace(/\^(-?\w)/g, '<sup>$1</sup>')
       .replace(/_(\w+)/g, '<sub>$1</sub>');
  return h.replace(/\n/g, '<br>');
}

views.formulas = async () => {
  cards.list = []; // a fresh shuffled deck each time you start Quick revise
  const all = await DB.getAll('formulas');
  const shown = all.filter(f => (fx.subject === 'all' || f.subject === fx.subject) && (!fx.fav || f.fav))
    .sort((a, b) => (b.fav - a.fav) || a.subject.localeCompare(b.subject) || (a.chapter || '').localeCompare(b.chapter || '') || a.title.localeCompare(b.title));
  return `<div id="fRoot">
    ${!all.length ? `<div class="card coming"><div class="ic">∑</div><h2>Formula Vault</h2>
      <p class="empty" style="margin-top:6px">Your personal formula notebook. Add formulas while studying and revise them quickly with flashcards.</p></div>` : `
    <div class="filters">
      <select id="fxSubj"><option value="all">All subjects (${all.length})</option>
        ${F_SUBJECTS.map(s => { const n = all.filter(f => f.subject === s).length; return n ? `<option ${fx.subject === s ? 'selected' : ''} value="${s}">${s} (${n})</option>` : ''; }).join('')}</select>
      <button class="btn ${fx.fav ? '' : 'ghost'} sm" data-fav-filter="1">★ Favourites</button>
    </div>
    <input class="search" id="fxSearch" type="search" placeholder="Search title, chapter, formula…">
    <button class="btn ghost" data-go="formulaCards" style="width:100%;margin-bottom:12px" ${shown.length ? '' : 'disabled'}>🃏 Quick revise (${shown.length} card${shown.length === 1 ? '' : 's'})</button>
    <div id="fxList">${shown.length ? shown.map(f => `<details class="formula" data-search="${esc((f.title + ' ' + f.chapter + ' ' + f.formula + ' ' + f.subject).toLowerCase())}">
        <summary><div class="f-head">
          <div style="flex:1;min-width:0"><div class="item-title">${esc(f.title)}</div>
            <div class="item-meta">${esc(f.subject)}${f.chapter ? ' · ' + esc(f.chapter) : ''}</div></div>
          <button class="star ${f.fav ? 'on' : ''}" data-star="${f.id}" aria-label="Favourite">${f.fav ? '★' : '☆'}</button>
        </div><div class="fx">${renderFormula(f.formula)}</div></summary>
        <div class="f-more">
          ${f.explanation ? `<h4>Explanation</h4><p>${esc(f.explanation)}</p>` : ''}
          ${f.example ? `<h4>Example</h4><p>${esc(f.example)}</p>` : ''}
          ${f.notes ? `<h4>My notes</h4><p>${esc(f.notes)}</p>` : ''}
          <div class="row"><button class="btn ghost sm" data-fedit="${f.id}">✎ Edit</button>
            <button class="btn danger sm" data-fdel="${f.id}">Delete</button></div>
        </div></details>`).join('') : `<p class="empty">No formulas match.</p>`}</div>
    <p class="empty" id="fxNoMatch" style="display:none">No matching formulas.</p>`}
    <div class="row">
      <button class="btn" data-go="formulaForm" style="flex:1">＋ Add formula</button>
      <button class="btn ghost" data-go="more">Back</button>
    </div>
  </div>`;
};

binders.formulas = () => {
  const $ = s => document.getElementById(s);
  if ($('fxSubj')) $('fxSubj').addEventListener('change', e => { fx.subject = e.target.value; rerender(); });
  if ($('fxSearch')) $('fxSearch').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    let n = 0;
    document.querySelectorAll('#fxList .formula').forEach(el => { const ok = !q || el.dataset.search.includes(q); el.style.display = ok ? '' : 'none'; if (ok) n++; });
    $('fxNoMatch').style.display = n || !document.querySelector('#fxList .formula') ? 'none' : '';
  });
  $('fRoot').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    try {
      if (d.favFilter) { fx.fav = !fx.fav; return rerender(); }
      if (d.star) {
        e.preventDefault(); // don't open/close the card
        const f = await DB.get('formulas', d.star);
        f.fav = !f.fav; f.updatedAt = Date.now();
        await DB.put('formulas', f);
        b.classList.toggle('on', f.fav); b.textContent = f.fav ? '★' : '☆';
        return toast(f.fav ? 'Added to favourites' : 'Removed from favourites');
      }
      if (d.fedit) return go('formulaForm', d.fedit);
      if (d.fdel) {
        if (!(await ask({ title: 'Delete this formula?', okText: 'Delete', danger: true }))) return;
        await DB.remove('formulas', d.fdel); toast('Formula deleted'); return rerender();
      }
    } catch (err) { console.error(err); toast('Error: ' + err.message, true); }
  });
};

// ---------- Add / edit ----------
views.formulaForm = async id => {
  const f = id ? await DB.get('formulas', id) : null;
  if (id && !f) throw new Error('This formula no longer exists.');
  const t = f || { subject: fx.subject !== 'all' ? fx.subject : 'Mathematics', chapter: '', title: '', formula: '', explanation: '', example: '', notes: '', fav: false };
  return `<p class="section-title">${f ? 'Edit formula' : 'New formula'}</p>
  <div class="card"><form id="fForm" novalidate>
    <label for="fSubject">Subject</label>
    <select id="fSubject">${F_SUBJECTS.map(s => `<option ${s === t.subject ? 'selected' : ''}>${s}</option>`).join('')}</select>
    <label for="fChapter">Chapter</label>
    <input id="fChapter" list="fChapters" value="${esc(t.chapter)}" placeholder="e.g. Trigonometry" maxlength="100" autocomplete="off">
    <datalist id="fChapters"></datalist>
    <label for="fTitle">Formula title</label>
    <input id="fTitle" value="${esc(t.title)}" placeholder="e.g. Quadratic formula" maxlength="100">
    <label for="fFormula">Formula</label>
    <textarea id="fFormula" rows="3" placeholder="x = {-b ± sqrt(b^2 - 4ac)}/{2a}">${esc(t.formula)}</textarea>
    <div class="symbar">${SYMBOLS.map(s => `<button type="button" data-sym="${s}">${s}</button>`).join('')}
      <button type="button" data-sym="^{}" title="Superscript">xⁿ</button><button type="button" data-sym="_{}" title="Subscript">xₙ</button>
      <button type="button" data-sym="{}/{}" title="Fraction">a/b</button></div>
    <p class="small" style="margin-top:6px">Write <b>x^2</b> or <b>x^{n+1}</b> for powers, <b>a_1</b> or <b>a_{n}</b> for subscripts, <b>{a}/{b}</b> for fractions.</p>
    <label>Preview</label><div class="fx" id="fPreview"></div>
    <label for="fExpl">Explanation</label>
    <textarea id="fExpl" rows="2" placeholder="What each symbol means, when to use it">${esc(t.explanation)}</textarea>
    <label for="fEx">Example</label>
    <textarea id="fEx" rows="2" placeholder="A solved example">${esc(t.example)}</textarea>
    <label for="fNotes">Personal notes</label>
    <textarea id="fNotes" rows="2" placeholder="Tricks, common mistakes…">${esc(t.notes)}</textarea>
    <label class="check"><input type="checkbox" id="fFav" ${t.fav ? 'checked' : ''}> ★ Favourite</label>
    <p class="form-error" id="fError"></p>
    <div class="row">
      <button type="submit" class="btn" style="flex:1">${f ? 'Save changes' : 'Add formula'}</button>
      <button type="button" class="btn ghost" data-go="formulas">Cancel</button>
    </div>
  </form></div>`;
};

binders.formulaForm = id => {
  const $ = s => document.getElementById(s);
  const preview = () => { $('fPreview').innerHTML = $('fFormula').value.trim() ? renderFormula($('fFormula').value) : '<span class="small">Your formula will appear here</span>'; };
  const fill = async () => {
    const subj = $('fSubject').value;
    const ex = subj === 'Mathematics' || subj === 'Physics' || subj === 'Chemistry' ? ['nda', 'cet'] : ['nda'];
    const names = new Set();
    for (const e of ex) (await chapterSuggestions(e, subj)).forEach(n => names.add(n));
    (await DB.getAll('formulas')).filter(f => f.subject === subj && f.chapter).forEach(f => names.add(f.chapter));
    $('fChapters').innerHTML = [...names].sort().map(n => `<option value="${esc(n)}">`).join('');
  };
  preview(); fill();
  $('fFormula').addEventListener('input', preview);
  $('fSubject').addEventListener('change', fill);
  document.querySelector('.symbar').addEventListener('click', e => {
    const b = e.target.closest('[data-sym]');
    if (!b) return;
    const ta = $('fFormula'), s = b.dataset.sym;
    const start = ta.selectionStart ?? ta.value.length, end = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, start) + s + ta.value.slice(end);
    const caret = start + (s.includes('{}') ? s.indexOf('{}') + 1 : s.length);
    ta.focus(); ta.setSelectionRange(caret, caret);
    preview();
  });
  $('fForm').addEventListener('submit', async e => {
    e.preventDefault();
    const title = $('fTitle').value.trim(), formula = $('fFormula').value.trim();
    if (!title) return ($('fError').textContent = 'Enter a formula title.');
    if (!formula) return ($('fError').textContent = 'Enter the formula.');
    if (formula.length > 1000) return ($('fError').textContent = 'Formula is too long (max 1000 characters).');
    try {
      const old = id ? await DB.get('formulas', id) : null;
      const now = Date.now();
      await DB.put('formulas', { ...(old || { createdAt: now }), id: old ? old.id : DB.uid(), subject: $('fSubject').value,
        chapter: $('fChapter').value.trim(), title, formula, explanation: $('fExpl').value.trim(), example: $('fEx').value.trim(),
        notes: $('fNotes').value.trim(), fav: $('fFav').checked, updatedAt: now });
      toast(old ? 'Formula updated' : 'Formula saved');
      go('formulas');
    } catch (ex) { $('fError').textContent = 'Could not save: ' + ex.message; }
  });
};

// ---------- Quick revise (flashcards) ----------
let cards = { list: [], i: 0, open: false };
views.formulaCards = async () => {
  if (!cards.list.length) {
    const all = (await DB.getAll('formulas')).filter(f => (fx.subject === 'all' || f.subject === fx.subject) && (!fx.fav || f.fav));
    cards = { list: all.sort(() => Math.random() - 0.5), i: 0, open: false };
  }
  if (!cards.list.length) return `<div class="card coming"><p class="empty">No formulas to revise.</p>
    <div class="row" style="justify-content:center"><button class="btn ghost" data-go="formulas">Back</button></div></div>`;
  const f = cards.list[cards.i];
  return `<div id="cardRoot">
    <p class="section-title">Quick revise · ${cards.i + 1} of ${cards.list.length}</p>
    <div class="card flash" data-flip="1">
      <div class="item-meta">${esc(f.subject)}${f.chapter ? ' · ' + esc(f.chapter) : ''}</div>
      <h2 style="margin:8px 0">${esc(f.title)}</h2>
      ${cards.open ? `<div class="fx">${renderFormula(f.formula)}</div>${f.explanation ? `<p class="small" style="margin-top:8px;white-space:pre-wrap">${esc(f.explanation)}</p>` : ''}`
        : `<p class="small" style="margin-top:16px">Recall the formula, then tap to check 👆</p>`}
    </div>
    <div class="row">
      <button class="btn ghost" data-step="-1" ${cards.i ? '' : 'disabled'}>‹ Prev</button>
      <button class="btn" data-step="1" style="flex:1">${cards.i + 1 < cards.list.length ? 'Next ›' : 'Finish ✓'}</button>
    </div>
    <div class="row"><button class="btn ghost" data-go="formulas" style="flex:1">Back to vault</button></div>
  </div>`;
};
binders.formulaCards = () => {
  document.getElementById('cardRoot')?.addEventListener('click', e => {
    if (e.target.closest('[data-flip]')) { cards.open = !cards.open; return rerender(); }
    const s = e.target.closest('[data-step]');
    if (!s) return;
    const n = cards.i + Number(s.dataset.step);
    if (n >= cards.list.length) { cards.list = []; toast('Revision round complete 🎉'); return go('formulas'); }
    cards.i = Math.max(0, n); cards.open = false; rerender();
  });
};
