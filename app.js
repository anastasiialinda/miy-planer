import * as db from './db.js';
import { mountInk, drawThumb } from './ink.js';

/* ---------- довідники ---------- */
const MON = ['Січень','Лютий','Березень','Квітень','Травень','Червень','Липень','Серпень','Вересень','Жовтень','Листопад','Грудень'];
const MONG = ['січня','лютого','березня','квітня','травня','червня','липня','серпня','вересня','жовтня','листопада','грудня'];
const MS = ['Січ','Лют','Бер','Кві','Тра','Чер','Лип','Сер','Вер','Жов','Лис','Гру'];
const WD = ['Понеділок','Вівторок','Середа','Четвер','П’ятниця','Субота','Неділя'];
const WS = ['Пн','Вт','Ср','Чт','Пт','Сб','Нд'];
const MOODS = [{ n:'Чудово', c:'#d9a640' }, { n:'Добре', c:'#8c9c4c' }, { n:'Спокійно', c:'#7fb4dc' }, { n:'Втомлено', c:'#a597c4' }, { n:'Сумно', c:'#4f6f96' }, { n:'Тривожно / зла', c:'#9b3349' }];
const SPORTS = ['Бокс','Зал','Біг','Інше'];
const CRY = ['#cfe5f4','#2f5d9e'];
const DEFCATS = ['Продукти','Доставка і кафе','Кава і перекуси','Одяг','Краса і догляд','Транспорт','Розваги','Дім','Подарунки','Інше'].map(name => ({ name, limit: 0 }));
const QUEST = ['Що було найкращим цього місяця?','Чим я пишаюся?','Що було важко і чого це мене навчило?','Що відпускаю, а що беру в наступний місяць?'];

/* ---------- утиліти ---------- */
const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const today = () => { const d = new Date(); d.setHours(0,0,0,0); return d; };
const key = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
const parse = k => { const [y,m,d] = k.split('-').map(Number); return new Date(y, m-1, d); };
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate()+n); return x; };
const dim = (y, m) => new Date(y, m+1, 0).getDate();
const mkey = (y, m) => y + '-' + String(m+1).padStart(2,'0');
const wdi = d => (d.getDay()+6) % 7;
const money = n => Math.round(n || 0).toLocaleString('uk-UA') + ' грн';
const fd = k => k ? (+k.slice(8)) + ' ' + MS[+k.slice(5,7)-1].toLowerCase() : '';
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const bar = (p, over) => `<div class="bar"><i class="${over ? 'over' : ''}" style="width:${Math.max(0, Math.min(100, p*100))}%"></i></div>`;
const stat = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;
const isDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2200); }

/* ---------- стан ---------- */
let tab = 'day', cur = today(), mcur = { y: cur.getFullYear(), m: cur.getMonth() };
let ink = null, inkDate = null, needR = false;
const get = k => db.get(k);
const day = k => get('day:' + k) || {};
const settings = () => get('settings') || {};
const cats = () => settings().cats || DEFCATS;
const syncM = () => { mcur = { y: cur.getFullYear(), m: cur.getMonth() }; };

function upd(k, fn, re = true) { const o = structuredClone(get(k) || {}); fn(o); db.put(k, o); if (re) render(); }
function setPath(o, p, v) { const ps = p.split('.'); let x = o; for (let i = 0; i < ps.length-1; i++) { const q = ps[i]; if (x[q] == null) x[q] = /^\d+$/.test(ps[i+1]) ? [] : {}; x = x[q]; } x[ps[ps.length-1]] = v; }
function sure(b) { if (b.dataset.sure) return true; b.dataset.sure = 1; const t = b.textContent; b.textContent = 'Видалити?'; b.classList.add('warn'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = t; b.classList.remove('warn'); } }, 2600); return false; }

/* ---------- рендер ---------- */
function isField(el) { return el && view.contains(el) && /INPUT|TEXTAREA|SELECT/.test(el.tagName); }
function soft() { if (isField(document.activeElement) || ink?.busy()) needR = true; else render(); }
view.addEventListener('focusout', () => setTimeout(() => { if (needR && !isField(document.activeElement)) render(); }, 0));

function render() {
  needR = false;
  view.classList.toggle('dayv', tab === 'day');
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab || (a.dataset.tab === 'more' && MORE.includes(tab))));
  if (tab === 'day') { renderDay(); return; }
  if (ink) { ink.destroy(); ink = null; inkDate = null; }
  view.innerHTML = (V[tab] || V.day)();
  if (tab === 'week') paintThumbs();
}
const MORE = ['more','goals','books','notes','year','sync'];
function setTab(t) { tab = t; if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t); render(); scrollTo(0, 0); }

/* ---------- День ---------- */
function renderDay() {
  const k = key(cur);
  if (!view.querySelector('#dtop')) { if (ink) { ink.destroy(); ink = null; } view.innerHTML = '<div id="dtop"></div><div class="inkwrap" id="ink"></div>'; inkDate = null; }
  $('#dtop').innerHTML = dayTop(k);
  if (inkDate !== k) {
    if (ink) ink.destroy();
    inkDate = k;
    const host = $('#ink');
    db.getInk('ink:' + k).then(data => {
      if (inkDate !== k) return;
      ink = mountInk(host, { data, dark: isDark, onSave: d => db.put('ink:' + k, d) });
    });
  } else ink?.relayout();
}
function dayTop(k) {
  const d = day(k), isT = k === key(today()), w = d.water || 0;
  const open = localStorage.getItem('trk-open') === '1' || innerWidth >= 1100;
  const ex = db.list('exp:').filter(([, e]) => e.date === k), exT = ex.reduce((a, [, e]) => a + e.amt, 0);
  const sum = [d.mood != null ? `<i class="mini" style="background:${MOODS[d.mood].c}"></i>` : '', d.cry === 1 ? '<i class="mini" style="background:#2f5d9e"></i>' : '', w ? w + ' скл.' : '', d.sport || '', d.read ? 'читала' : ''].filter(Boolean).join(' · ');
  return `<div class="dnav"><button data-a="dprev" aria-label="Попередній день">‹</button><div><b>${isT ? 'Сьогодні' : WD[wdi(cur)]}</b><span>${isT ? WD[wdi(cur)].toLowerCase() + ', ' : ''}${cur.getDate()} ${MONG[cur.getMonth()]}</span></div><button data-a="dnext" aria-label="Наступний день">›</button>${isT ? '' : '<button class="today" data-a="dtoday">Сьогодні</button>'}</div>
  <details class="card trk c-bl" ${open ? 'open' : ''} id="trk"><summary><h3>Трекери дня</h3><span class="sum">${sum || 'натисни, щоб відмітити'}</span></summary>
  <div class="tg">
    <div><div class="tl">Настрій</div><div class="moods">${MOODS.map((m, i) => `<button class="mood ${d.mood === i ? 'on' : ''}" data-a="mood" data-v="${i}" style="--m:${m.c}" aria-label="${m.n}"></button>`).join('')}</div><div class="mname">${d.mood != null ? MOODS[d.mood].n : ''}</div></div>
    <div><div class="tl">Сльози</div><div class="chips c-bl"><button class="chip ${d.cry === 0 ? 'on' : ''}" data-a="cry" data-v="0">Не плакала</button><button class="chip ${d.cry === 1 ? 'on' : ''}" data-a="cry" data-v="1">Плакала</button></div>
      <div class="tl" style="margin-top:12px">Вода · ${w}</div><div class="water">${[...Array(10)].map((_, i) => `<button class="gl ${i < w ? 'on' : ''}" data-a="water" data-v="${i+1}" aria-label="${i+1} склянок"></button>`).join('')}</div></div>
    <div><div class="tl">Їжа</div><div class="chips c-ol"><button class="chip ${d.food === 'home' ? 'on' : ''}" data-a="food" data-v="home">Домашня</button><button class="chip ${d.food === 'del' ? 'on' : ''}" data-a="food" data-v="del">Доставка / кафе</button></div>
      <div class="tl" style="margin-top:12px">Спорт</div><div class="chips c-ol">${SPORTS.map(s => `<button class="chip ${d.sport === s ? 'on' : ''}" data-a="sport" data-v="${s}">${s}</button>`).join('')}</div>
      ${d.sport ? `<label>Хвилин<input type="number" inputmode="numeric" data-k="day:${k}" data-p="smin" value="${d.smin ?? ''}"></label>` : ''}</div>
    <div><div class="tl">Читання</div><div class="chips c-bu"><button class="chip ${d.read ? 'on' : ''}" data-a="read">${d.read ? 'Читала ✓' : 'Читала сьогодні'}</button></div>
      <div class="row" style="margin-top:6px"><label>Сторінок<input type="number" inputmode="numeric" data-k="day:${k}" data-p="pages" value="${d.pages ?? ''}"></label><label>Хвилин<input type="number" inputmode="numeric" data-k="day:${k}" data-p="mins" value="${d.mins ?? ''}"></label></div></div>
  </div>
  <div class="row" style="margin-top:14px"><span class="mute small">${ex.length ? 'Витрати: ' + money(exT) : 'Витрат ще немає'}</span><button class="addexp" data-a="expsheet">+ Витрата</button></div>
  </details>`;
}

/* ---------- Тиждень ---------- */
const V = {};
V.week = () => {
  const st = addD(cur, -wdi(cur)), days = [...Array(7)].map((_, i) => addD(st, i)), en = days[6], wk = 'week:' + key(st), w = get(wk) || {};
  const sp = days.filter(d => day(key(d)).sport).length, tk = key(today());
  return `<div class="dnav"><button data-a="wprev" aria-label="Попередній тиждень">‹</button><div><b>Тиждень</b><span>${st.getDate()} ${MONG[st.getMonth()]} – ${en.getDate()} ${MONG[en.getMonth()]}</span></div><button data-a="wnext" aria-label="Наступний тиждень">›</button></div>
  <div class="grid">
  <section class="card"><h3>Фокус тижня</h3><textarea data-k="${wk}" data-p="focus" placeholder="Що головне цього тижня?">${esc(w.focus)}</textarea></section>
  <section class="card c-ol"><h3>Тренування</h3><p class="big">${sp} <small>з 3</small></p>${bar(sp/3)}<p class="mute small" style="margin:0">${sp >= 3 ? 'Ціль тижня виконана!' : sp === 2 ? 'Мінімум є. Ще одне — і буде 3.' : 'Ціль: 2–3 тренування на тиждень.'}</p></section>
  </div>
  <div class="week">${days.map(d => { const k = key(d), o = day(k); return `<button class="wd ${k === tk ? 'now' : ''}" data-a="go" data-v="${k}"><div class="wh"><b>${WS[wdi(d)]}</b><span>${d.getDate()} ${MONG[d.getMonth()]}</span></div><canvas data-thumb="${k}" aria-hidden="true"></canvas><div class="ic">${o.mood != null ? `<i class="mini" style="background:${MOODS[o.mood].c}"></i>` : ''}${o.cry === 1 ? '<i class="mini" style="background:#2f5d9e"></i>' : ''}${o.sport ? o.sport : ''}${o.water ? ' · ' + o.water + ' скл.' : ''}</div></button>`; }).join('')}</div>`;
};
function paintThumbs() {
  view.querySelectorAll('canvas[data-thumb]').forEach(c => db.getInk('ink:' + c.dataset.thumb).then(d => c.isConnected && drawThumb(c, d, isDark())));
}

/* ---------- Місяць ---------- */
const mnav = sub => `<div class="dnav"><button data-a="mprev" aria-label="Попередній місяць">‹</button><div><b>${MON[mcur.m]} ${mcur.y}</b><span>${sub}</span></div><button data-a="mnext" aria-label="Наступний місяць">›</button></div>`;
function monthStats(y, m) {
  const mk = mkey(y, m), r = { cry: 0, sport: 0, del: 0, pages: 0, mc: MOODS.map(() => 0) };
  for (const [k, o] of db.list('day:' + mk)) { if (o.cry === 1) r.cry++; if (o.sport) r.sport++; if (o.food === 'del') r.del++; r.pages += +o.pages || 0; if (o.mood != null) r.mc[o.mood]++; }
  const top = r.mc.indexOf(Math.max(...r.mc)); r.top = Math.max(...r.mc) ? MOODS[top].n : '—';
  r.books = db.list('book:').filter(([, b]) => b.status === 'done' && (b.end || '').startsWith(mk)).length;
  return r;
}
V.month = () => {
  const { y, m } = mcur, n = dim(y, m), first = wdi(new Date(y, m, 1)), mk = 'month:' + mkey(y, m), mo = get(mk) || {}, tk = key(today());
  let cells = ''; for (let i = 0; i < first; i++) cells += '<span></span>';
  for (let d = 1; d <= n; d++) { const k = key(new Date(y, m, d)), o = day(k); cells += `<button class="cell ${k === tk ? 'now' : ''}" data-a="go" data-v="${k}" ${o.mood != null ? `style="--m:${MOODS[o.mood].c}"` : ''} aria-label="${d} ${MONG[m]}"><b>${d}</b><span class="mk">${o.cry === 1 ? '<i class="cd"></i>' : ''}${o.sport ? '<i class="sd"></i>' : ''}</span></button>`; }
  const hs = mo.habits || [], s = monthStats(y, m);
  return `${mnav('план і підсумки')}
  <section class="card"><h3>Цілі та важливе</h3><textarea data-k="${mk}" data-p="focus" placeholder="Що хочу встигнути цього місяця, важливі дати…">${esc(mo.focus)}</textarea></section>
  <section class="card c-bl"><h3>Календар настрою</h3><div class="cal">${WS.map(w => `<span class="wh">${w}</span>`).join('')}${cells}</div>
  <div class="legend"><span>Колір — настрій</span><span><i class="cd" style="width:9px;height:9px"></i>плакала</span><span><i class="sd" style="width:9px;height:9px;border-radius:2px"></i>спорт</span></div></section>
  <section class="card c-ol"><h3>Трекер звичок</h3>
  ${hs.length ? '' : '<p class="mute small" style="margin:0">Додай звичку і зафарбовуй кружечок за кожен день, коли вона була.</p>'}
  ${hs.map((h, i) => `<div class="habit"><div class="row"><input data-k="${mk}" data-p="habits.${i}.name" value="${esc(h.name)}" placeholder="Назва звички" aria-label="Назва звички"><span class="mute small">${(h.done || []).length}/${n}</span><button class="x" data-a="hdel" data-v="${i}" aria-label="Видалити звичку">×</button></div>
  <div class="cirs">${[...Array(n)].map((_, d) => `<button class="cir ${(h.done || []).includes(d+1) ? 'on' : ''}" data-a="hday" data-h="${i}" data-v="${d+1}" aria-label="${d+1} ${MONG[m]}">${d+1}</button>`).join('')}</div></div>`).join('')}
  <div class="row" style="margin-top:12px"><button class="pri" data-a="hadd">+ Звичка</button>${hs.length ? '' : '<button data-a="hcopy">Взяти з минулого місяця</button>'}</div></section>
  <section class="card c-bu"><h3>Рефлексія місяця</h3><div class="stats">${stat(s.cry, 'днів плакала')}${stat(s.sport, 'тренувань')}${stat(s.books, 'книжок')}${stat(s.pages, 'сторінок')}${stat(s.del, 'днів доставки')}${stat(s.top, 'найчастіший настрій')}</div>
  ${QUEST.map((q, i) => `<label>${q}<textarea data-k="${mk}" data-p="refl.${i}">${esc(mo.refl?.[i])}</textarea></label>`).join('')}</section>`;
};

/* ---------- Гроші ---------- */
V.money = () => {
  const { y, m } = mcur, mk = mkey(y, m), cs = cats(), s = settings();
  const list = db.list('exp:').filter(([, e]) => (e.date || '').startsWith(mk)).sort((a, b) => b[1].date.localeCompare(a[1].date));
  const by = {}; list.forEach(([, e]) => by[e.cat] = (by[e.cat] || 0) + e.amt);
  const total = list.reduce((a, [, e]) => a + e.amt, 0), lim = cs.reduce((a, c) => a + (+c.limit || 0), 0);
  const saves = db.list('save:').sort((a, b) => (b[1].date || '').localeCompare(a[1].date || ''));
  const saved = saves.reduce((a, [, x]) => a + (+x.amt || 0), 0), tgt = +s.saveTarget || 0;
  return `${mnav('фінанси')}
  <div class="grid">
  <section class="card c-bu"><h3>Витрачено</h3><p class="big">${money(total)}</p>${lim ? bar(total/lim, total > lim) + `<p class="mute small" style="margin:0">Бюджет ${money(lim)} · ${total > lim ? 'перевищено на ' + money(total - lim) : 'залишилось ' + money(lim - total)}</p>` : '<p class="mute small">Впиши ліміти в категоріях нижче.</p>'}
  <button class="pri" data-a="expsheet" style="margin-top:10px;width:100%">+ Додати витрату</button></section>
  <section class="card c-ol"><h3>Накопичення</h3><p class="big">${money(saved)}${tgt ? ` <small>з ${money(tgt)}</small>` : ''}</p>${tgt ? bar(saved/tgt) + `<p class="mute small" style="margin:0">${saved >= tgt ? 'Ціль досягнута!' : Math.floor(saved/tgt*100) + '% · лишилося ' + money(tgt - saved)}</p>` : ''}
  <div class="row" style="margin-top:6px"><label>На що збираю<input data-k="settings" data-p="saveName" value="${esc(s.saveName)}" placeholder="Наприклад, машина"></label><label>Сума, грн<input type="number" inputmode="decimal" data-k="settings" data-p="saveTarget" data-re value="${s.saveTarget ?? ''}"></label></div>
  <div class="row" style="margin-top:10px"><input id="samt" type="number" inputmode="decimal" placeholder="Відклала, грн" aria-label="Сума"><button class="pri" data-a="sadd">Додати</button></div>
  <p class="mute small">Взяла з накопичень — впиши суму з мінусом.</p>
  ${saves.length ? `<ul class="list">${saves.slice(0, 6).map(([id, x]) => `<li><span>${fd(x.date)}</span><span></span><b>${x.amt > 0 ? '+' : ''}${money(x.amt)}</b><button class="x" data-a="sdel" data-v="${esc(id)}" aria-label="Видалити">×</button></li>`).join('')}</ul>` : ''}</section>
  </div>
  <section class="card c-bu"><h3>Категорії та ліміти</h3>${cs.map((c, i) => { const sp = by[c.name] || 0, l = +c.limit || 0; return `<div style="margin-bottom:12px"><div class="row" style="justify-content:space-between"><b style="font-weight:500">${esc(c.name)}</b><span class="mute small">${money(sp)}${l ? ' з ' + money(l) : ''}</span></div>${l ? bar(sp/l, sp > l) : ''}<div class="row"><span class="mute small">Ліміт</span><input style="max-width:140px;min-height:38px;padding:6px 10px" type="number" inputmode="decimal" data-k="settings" data-p="cats.${i}.limit" data-re value="${l || ''}" placeholder="без ліміту"></div></div>`; }).join('')}</section>
  <section class="card c-bu"><h3>Усі витрати місяця</h3>${list.length ? `<ul class="list">${list.map(([id, e]) => `<li><span>${fd(e.date)}</span><span>${esc(e.cat)}${e.note ? ' · ' + esc(e.note) : ''}</span><b>${money(e.amt)}</b><button class="x" data-a="edel" data-v="${esc(id)}" aria-label="Видалити">×</button></li>`).join('')}</ul>` : '<p class="mute small" style="margin:0">Ще немає записів.</p>'}</section>`;
};
function expSheet() {
  const sh = $('#sheet'), k = key(cur);
  sh.innerHTML = `<div class="pane" role="dialog" aria-label="Нова витрата"><h3>Нова витрата</h3>
  <input id="eamt" type="number" inputmode="decimal" placeholder="Сума, грн" aria-label="Сума">
  <div class="chips" style="margin:10px 0">${cats().map((c, i) => `<button class="chip ${i ? '' : 'on'}" data-cat="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div>
  <input id="enote" placeholder="На що (необов’язково)" aria-label="На що">
  <div class="row" style="margin-top:10px"><input id="edate" type="date" value="${tab === 'money' && !(mcur.y === today().getFullYear() && mcur.m === today().getMonth()) ? key(new Date(mcur.y, mcur.m, 1)) : (tab === 'day' ? k : key(today()))}" aria-label="Дата"><button data-x="cancel">Скасувати</button><button class="pri" data-x="ok">Додати</button></div></div>`;
  sh.hidden = false; setTimeout(() => $('#eamt').focus(), 50);
  sh.onclick = e => {
    const c = e.target.closest('[data-cat]'); if (c) { sh.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('on', b === c)); return; }
    if (e.target === sh || e.target.dataset.x === 'cancel') { sh.hidden = true; return; }
    if (e.target.dataset.x === 'ok') {
      const a = parseFloat(($('#eamt').value || '').replace(',', '.')); if (!(a > 0)) { toast('Впиши суму'); return; }
      db.put('exp:' + nid(), { date: $('#edate').value || k, amt: a, cat: sh.querySelector('[data-cat].on')?.dataset.cat || 'Інше', note: $('#enote').value.trim() });
      sh.hidden = true; toast('Витрату додано'); render();
    }
  };
}

/* ---------- Ще ---------- */
V.more = () => `<h1 style="margin-top:6px">Ще</h1><div class="menu">
  ${[['goals','Цілі року','5 сфер по 5 цілей'],['books','Книжки','читаю і прочитане'],['notes','Нотатки','думки та ідеї'],['year','Мій рік','мозаїки і цифри'],['sync','Синхронізація','iPhone та iPad']].map(([t, a, b]) => `<a href="#${t}" data-tab="${t}"><b>${a}</b><span>${b}</span></a>`).join('')}</div>`;

V.goals = () => {
  const y = mcur.y, gk = 'goals:' + y, g = get(gk) || {}, sp = g.spheres || [];
  return `<div class="dnav"><button data-a="yprev" aria-label="Попередній рік">‹</button><div><b>Цілі ${y}</b><span>5 сфер по 5 цілей</span></div><button data-a="ynext" aria-label="Наступний рік">›</button></div>
  <section class="card">${[0,1,2,3,4].map(i => { const s = sp[i] || {}; return `<div class="goal" ${i ? '' : 'style="border:0;margin:0;padding:0"'}><input class="sphere" data-k="${gk}" data-p="spheres.${i}.name" value="${esc(s.name)}" placeholder="Сфера ${i+1}: наприклад, здоров’я" aria-label="Сфера ${i+1}">
    ${[0,1,2,3,4].map(j => { const it = s.items?.[j] || {}; return `<div class="gi ${it.done ? 'done' : ''}"><button class="ck ${it.done ? 'on' : ''}" data-a="gck" data-i="${i}" data-j="${j}" aria-label="Виконано"></button><input type="text" data-k="${gk}" data-p="spheres.${i}.items.${j}.t" value="${esc(it.t)}" placeholder="Ціль ${j+1}" aria-label="Ціль ${j+1}"></div>`; }).join('')}</div>`; }).join('')}</section>`;
};

V.books = () => {
  const y = mcur.y, goal = +settings().bookGoal || 0, ord = { reading: 0, want: 1, done: 2 };
  const bs = db.list('book:').sort((a, b) => (ord[a[1].status] - ord[b[1].status]) || (b[1].end || '').localeCompare(a[1].end || ''));
  const done = bs.filter(([, b]) => b.status === 'done' && (b.end || '').startsWith(y)).length;
  return `<div class="dnav"><button data-a="yprev">‹</button><div><b>Книжки ${y}</b><span>читання</span></div><button data-a="ynext">›</button></div>
  <section class="card c-bu"><h3>Прочитано за рік</h3><p class="big">${done}${goal ? ` <small>з ${goal}</small>` : ''}</p>${goal ? bar(done/goal) : ''}<label>Ціль на рік<input type="number" inputmode="numeric" data-k="settings" data-p="bookGoal" data-re value="${goal || ''}"></label></section>
  <section class="card"><h3>Додати книжку</h3><div class="row"><input id="bt" placeholder="Назва" aria-label="Назва"><input id="ba" placeholder="Автор" aria-label="Автор"><button class="pri" data-a="badd">Додати</button></div></section>
  ${bs.map(([id, b]) => `<section class="card c-bu"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div><b style="font-weight:600">${esc(b.title)}</b><div class="mute small">${esc(b.author)}</div></div><button class="x" data-a="bdel" data-v="${esc(id)}" aria-label="Видалити">×</button></div>
  <div class="seg" style="margin-top:10px">${[['want','Хочу'],['reading','Читаю'],['done','Прочитала']].map(([v, l]) => `<button class="${b.status === v ? 'on' : ''}" data-a="bstat" data-id="${esc(id)}" data-v="${v}">${l}</button>`).join('')}</div>
  <div class="stars">${[1,2,3,4,5].map(n => `<button class="${(b.rating || 0) >= n ? 'on' : ''}" data-a="bstar" data-id="${esc(id)}" data-v="${n}" aria-label="${n} з 5">★</button>`).join('')}</div>
  <textarea data-k="book:${esc(id)}" data-p="thoughts" placeholder="Думки, цитати…">${esc(b.thoughts)}</textarea></section>`).join('')}`;
};

V.notes = () => {
  const ns = db.list('note:').sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
  return `<h1 style="margin-top:6px">Нотатки</h1><button class="pri" data-a="nadd" style="margin-bottom:12px">+ Нова нотатка</button>
  <div class="grid">${ns.map(([id, n]) => `<section class="card"><div class="row" style="flex-wrap:nowrap"><input data-k="note:${esc(id)}" data-p="title" value="${esc(n.title)}" placeholder="Без назви" style="font-weight:600;background:none;padding-left:0" aria-label="Заголовок"><button class="x" data-a="ndel" data-v="${esc(id)}" aria-label="Видалити">×</button></div><textarea data-k="note:${esc(id)}" data-p="text" style="min-height:140px" aria-label="Текст">${esc(n.text)}</textarea><p class="mute small" style="margin:6px 0 0">${new Date(n.at).toLocaleDateString('uk-UA')}</p></section>`).join('')}</div>`;
};

V.year = () => {
  const y = mcur.y; let mood = '', cry = ''; const mc = MOODS.map(() => 0), cc = [0, 0], sport = {}; let rd = 0, pages = 0, home = 0, del = 0;
  for (let m = 0; m < 12; m++) { const n = dim(y, m); mood += `<span>${MS[m]}</span>`; cry += `<span>${MS[m]}</span>`;
    for (let d = 1; d <= 31; d++) { if (d > n) { mood += '<i class="no"></i>'; cry += '<i class="no"></i>'; continue; }
      const o = day(key(new Date(y, m, d)));
      mood += `<i${o.mood != null ? ` style="background:${MOODS[o.mood].c}"` : ''}></i>`; cry += `<i${o.cry != null ? ` style="background:${CRY[o.cry]}"` : ''}></i>`;
      if (o.mood != null) mc[o.mood]++; if (o.cry != null) cc[o.cry]++; if (o.sport) sport[o.sport] = (sport[o.sport] || 0) + 1;
      if (o.read || o.pages) rd++; pages += +o.pages || 0; if (o.food === 'home') home++; if (o.food === 'del') del++; } }
  const books = db.list('book:').filter(([, b]) => b.status === 'done' && (b.end || '').startsWith(y)).length;
  const mon = [...Array(12)].map((_, m) => db.list('exp:').filter(([, e]) => (e.date || '').startsWith(mkey(y, m))).reduce((a, [, e]) => a + e.amt, 0));
  const mx = Math.max(...mon, 1), spT = Object.values(sport).reduce((a, b) => a + b, 0);
  return `<div class="dnav"><button data-a="yprev">‹</button><div><b>Мій рік ${y}</b><span>мозаїки і цифри</span></div><button data-a="ynext">›</button></div>
  <section class="card c-bl"><h3>Настрій року</h3><div class="mos">${mood}</div><div class="legend">${MOODS.map((x, i) => `<span><i style="background:${x.c}"></i>${x.n} · ${mc[i]}</span>`).join('')}</div></section>
  <section class="card c-bl"><h3>Сльози</h3><div class="mos">${cry}</div><div class="legend"><span><i style="background:${CRY[0]}"></i>не плакала · ${cc[0]}</span><span><i style="background:${CRY[1]}"></i>плакала · ${cc[1]}</span></div></section>
  <section class="card c-ol"><h3>Рік у цифрах</h3><div class="stats">${stat(books, 'книжок')}${stat(rd, 'днів читання')}${stat(pages, 'сторінок')}${stat(spT, 'тренувань')}${SPORTS.map(s => stat(sport[s] || 0, s.toLowerCase())).join('')}${stat(home, 'днів домашньої їжі')}${stat(del, 'днів доставки')}${stat(money(mon.reduce((a, b) => a + b, 0)), 'витрачено')}</div></section>
  <section class="card c-bu"><h3>Витрати по місяцях</h3>${mon.map((v, m) => `<div class="mrow"><span>${MS[m]}</span>${bar(v/mx)}<b>${v ? money(v) : '—'}</b></div>`).join('')}</section>`;
};

V.sync = () => {
  const s = db.status;
  if (s.state === 'off') return `<h1 style="margin-top:6px">Синхронізація</h1><section class="card"><p style="margin-top:0">Зараз записи зберігаються тільки на цьому пристрої.</p><p class="mute small">Щоб бачити планер і на iPhone, і на iPad, впиши адреси Supabase у файл <b>config.js</b> — як в інструкції — і онови програму на GitHub.</p>${backup()}</section>`;
  if (s.email) return `<h1 style="margin-top:6px">Синхронізація</h1><section class="card c-ol"><h3>Увійшла</h3><p style="margin-top:0">${esc(s.email)}</p>
    <p class="mute small">${s.state === 'sync' ? 'Синхронізую…' : s.state === 'error' ? 'Помилка: ' + esc(s.msg) : s.last ? 'Остання синхронізація: ' + s.last.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }) : ''}</p>
    <div class="row"><button class="pri" data-a="syncnow">Синхронізувати зараз</button><button data-a="signout">Вийти</button></div>${backup()}</section>`;
  return `<h1 style="margin-top:6px">Синхронізація</h1><section class="card"><p style="margin-top:0">Увійди однаковою поштою на iPhone та iPad — і записи будуть однакові.</p>
    <form id="auth"><input id="em" type="email" autocomplete="email" placeholder="Пошта" aria-label="Пошта" required><input id="pw" type="password" autocomplete="current-password" placeholder="Пароль (від 6 символів)" aria-label="Пароль" required minlength="6" style="margin-top:8px">
    <div class="row" style="margin-top:10px"><button class="pri" type="submit" data-mode="in">Увійти</button><button type="submit" data-mode="up">Створити акаунт</button></div></form>
    <p class="mute small">${s.state === 'offline' ? esc(s.msg) : 'Записи, зроблені до входу, теж перенесуться.'}</p>${backup()}</section>`;
};
const backup = () => `<h3 style="margin-top:20px">Резервна копія</h3><p class="mute small" style="margin:0 0 8px">Збережи всі записи файлом — про всяк випадок.</p><button data-a="export">Завантажити копію</button>`;

/* ---------- події ---------- */
view.addEventListener('click', async e => {
  const t = e.target.closest('a[data-tab]'); if (t) { e.preventDefault(); setTab(t.dataset.tab); return; }
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v, k = key(cur), mk = 'month:' + mkey(mcur.y, mcur.m);
  const A = {
    dprev: () => { cur = addD(cur, -1); syncM(); render(); }, dnext: () => { cur = addD(cur, 1); syncM(); render(); },
    dtoday: () => { cur = today(); syncM(); render(); },
    wprev: () => { cur = addD(cur, -7); syncM(); render(); }, wnext: () => { cur = addD(cur, 7); syncM(); render(); },
    mprev: () => { mcur = mcur.m ? { y: mcur.y, m: mcur.m-1 } : { y: mcur.y-1, m: 11 }; render(); },
    mnext: () => { mcur = mcur.m < 11 ? { y: mcur.y, m: mcur.m+1 } : { y: mcur.y+1, m: 0 }; render(); },
    yprev: () => { mcur.y--; render(); }, ynext: () => { mcur.y++; render(); },
    go: () => { cur = parse(v); syncM(); setTab('day'); },
    mood: () => upd('day:' + k, o => { o.mood = o.mood === +v ? null : +v; }),
    cry: () => upd('day:' + k, o => { o.cry = o.cry === +v ? null : +v; }),
    water: () => upd('day:' + k, o => { o.water = o.water === +v ? +v - 1 : +v; }),
    food: () => upd('day:' + k, o => { o.food = o.food === v ? null : v; }),
    sport: () => upd('day:' + k, o => { o.sport = o.sport === v ? null : v; }),
    read: () => upd('day:' + k, o => { o.read = !o.read; }),
    expsheet: expSheet,
    edel: () => { if (sure(b)) { db.put('exp:' + v, null); render(); } },
    sadd: () => { const x = parseFloat(($('#samt').value || '').replace(',', '.')); if (!x) { toast('Впиши суму'); return; } db.put('save:' + nid(), { date: key(today()), amt: x }); render(); },
    sdel: () => { if (sure(b)) { db.put('save:' + v, null); render(); } },
    hadd: () => upd(mk, o => { (o.habits = o.habits || []).push({ name: '', done: [] }); }),
    hdel: () => { if (sure(b)) upd(mk, o => { o.habits.splice(+v, 1); }); },
    hday: () => upd(mk, o => { const h = o.habits[+b.dataset.h], n = +v, dn = h.done || []; h.done = dn.includes(n) ? dn.filter(x => x !== n) : [...dn, n]; }),
    hcopy: () => { const p = mcur.m ? mkey(mcur.y, mcur.m-1) : mkey(mcur.y-1, 11), ph = (get('month:' + p) || {}).habits || []; if (!ph.length) { toast('У минулому місяці звичок немає'); return; } upd(mk, o => { o.habits = ph.map(h => ({ name: h.name, done: [] })); }); },
    gck: () => upd('goals:' + mcur.y, o => { const i = +b.dataset.i, j = +b.dataset.j; setPath(o, `spheres.${i}.items.${j}.done`, !o.spheres?.[i]?.items?.[j]?.done); }),
    badd: () => { const t = $('#bt').value.trim(); if (!t) { toast('Впиши назву'); return; } db.put('book:' + nid(), { title: t, author: $('#ba').value.trim(), status: 'reading', start: key(today()), rating: 0 }); render(); },
    bstat: () => upd('book:' + b.dataset.id, o => { o.status = v; if (v === 'done' && !o.end) o.end = key(today()); }),
    bstar: () => upd('book:' + b.dataset.id, o => { o.rating = o.rating === +v ? 0 : +v; }),
    bdel: () => { if (sure(b)) { db.put('book:' + v, null); render(); } },
    nadd: () => { db.put('note:' + nid(), { title: '', text: '', at: Date.now() }); render(); },
    ndel: () => { if (sure(b)) { db.put('note:' + v, null); render(); } },
    syncnow: () => db.syncNow(),
    signout: async () => { await db.signOut(); render(); },
    export: async () => { const blob = new Blob([JSON.stringify(await db.exportAll())], { type: 'application/json' }); const u = URL.createObjectURL(blob); const l = document.createElement('a'); l.href = u; l.download = 'miy-planer-' + key(today()) + '.json'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); },
  };
  A[a]?.();
});
view.addEventListener('toggle', e => { if (e.target.id === 'trk') { localStorage.setItem('trk-open', e.target.open ? '1' : '0'); ink?.relayout(); } }, true);
view.addEventListener('input', e => {
  const t = e.target, k = t.dataset.k; if (!k) return;
  const v = t.type === 'number' ? (t.value === '' ? null : +t.value) : t.value;
  const o = structuredClone(get(k) || {});
  if (k === 'settings' && t.dataset.p.startsWith('cats') && !o.cats) o.cats = structuredClone(DEFCATS);
  setPath(o, t.dataset.p, v); db.put(k, o);
  if ('re' in t.dataset) needR = true;
});
view.addEventListener('submit', async e => {
  if (e.target.id !== 'auth') return; e.preventDefault();
  const mode = e.submitter?.dataset.mode || 'in', em = $('#em').value.trim(), pw = $('#pw').value;
  try {
    if (mode === 'up') { const r = await db.signUp(em, pw); toast(r === 'confirm' ? 'Перевір пошту і підтверди акаунт, потім увійди' : 'Акаунт створено'); }
    else { await db.signIn(em, pw); toast('Вхід виконано'); }
  } catch (err) { toast(err.message === 'Invalid login credentials' ? 'Неправильна пошта або пароль' : err.message); }
  render();
});
document.querySelector('.tabbar').addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); if (a.dataset.tab === 'day' && tab === 'day') { cur = today(); syncM(); } setTab(a.dataset.tab); });
$('#sync').addEventListener('click', () => setTab('sync'));
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && h !== tab && (V[h] || h === 'day')) { tab = h; render(); } });
addEventListener('pagehide', () => ink?.flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) ink?.flush(); else if (key(today()) !== inkDate && tab === 'day' && cur < today() && key(cur) === inkDate) { /* лишаємо обраний день */ } });

function paintSync() {
  const s = db.status, b = $('#sync');
  const txt = { off: 'Лише тут', 'signed-out': 'Увійти', ok: 'Синхронізовано', sync: 'Синхронізую…', error: 'Помилка', offline: 'Офлайн' }[s.state] || '';
  b.textContent = txt; b.className = 'sync ' + ({ ok: 'ok', sync: 'sync-run', error: 'err' }[s.state] || '');
}
db.onChange(keys => {
  paintSync();
  if (keys.some(x => x === 'ink:' + inkDate) && ink && !ink.busy()) db.getInk('ink:' + inkDate).then(d => ink?.setData(d));
  if (keys.length || tab === 'sync') soft();
});

/* ---------- старт ---------- */
(async () => {
  await db.init();
  const h = location.hash.slice(1); if (h && (V[h] || h === 'day')) tab = h;
  render(); paintSync();
  db.initSync();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
