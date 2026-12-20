import * as db from './db.js';
import { mountInk, drawThumb } from './ink.js';
import { CATS, REPEAT, REMIND, eventsOn, timelineHTML, bindTimeline, toMin, fromMin, icsEvent, icsAllDay, openIcs } from './sched.js';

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
const QUOTES = ["Ти вже робиш більше, ніж тобі здається.", "Маленький крок сьогодні — велика зміна завтра.", "Ти молодець, навіть якщо сьогодні просто трималася.", "Не ідеально, але по-своєму — і цього досить.", "Твоя швидкість — правильна швидкість.", "Відпочинок — теж частина плану.", "Ти справляєшся. Справді.", "Сьогодні — гарний день, щоб бути до себе добрішою.", "Все, що ти посієш зараз, обов’язково проросте.", "Один пункт зі списку — вже перемога.", "Ти сильніша, ніж учорашні сумніви.", "Дихай. Все складеться.", "Твої старання помітні — навіть коли здається, що ні.", "Не порівнюй свій початок із чужою серединою.", "Сьогодні можна просто бути.", "Ти маєш право на паузу і на новий старт.", "Кожен день — нова сторінка, і ручка в тебе.", "Дисципліна — це турбота про себе з майбутнього.", "Ти вже далеко від того місця, де починала.", "Зроби сьогодні те, за що завтрашня ти скаже «дякую».", "Ти — найкращий проєкт, над яким варто працювати.", "Достатньо зробити трохи, але щодня.", "Помилки — це просто досвід із поганим піаром.", "У тебе все вийде. Може, не одразу — але вийде.", "Будь собі подругою, а не критиком.", "Найважче — почати. Решта піде легше.", "Сили приходять тоді, коли ти рухаєшся.", "Ти заслуговуєш на все хороше, що плануєш.", "Тиха наполегливість перемагає гучні обіцянки.", "Сьогодні ти ближче до мрії, ніж учора."];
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
// писати від руки можна на планшеті (iPad показує себе як Mac, але має сенсорний екран)
const canHand = () => navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) >= 700;
let refocus = null;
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
let schedBusy = false;
function soft() { if (isField(document.activeElement) || ink?.busy() || schedBusy || !$('#sheet').hidden) needR = true; else render(); }
view.addEventListener('focusout', () => setTimeout(() => { if (needR && !isField(document.activeElement)) render(); }, 0));

let lastView = '';
function render() {
  needR = false;
  const vk = tab + (tab === 'day' ? key(cur) : tab === 'week' ? key(addD(cur, -wdi(cur))) : mkey(mcur.y, mcur.m));
  if (vk !== lastView) { lastView = vk; view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); clearTimeout(render.t); render.t = setTimeout(() => view.classList.remove('enter'), 700); }
  view.classList.toggle('dayv', tab === 'day');
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab || (a.dataset.tab === 'more' && MORE.includes(tab))));
  if (tab === 'day') { renderDay(); return; }
  if (ink) { ink.destroy(); ink = null; inkDate = null; }
  view.innerHTML = (V[tab] || V.day)();
}
const MORE = ['more','goals','books','notes','year','sync'];
function setTab(t) { tab = t; if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t); render(); scrollTo(0, 0); }

/* ---------- День ---------- */
function renderDay() {
  const k = key(cur);
  if (!view.querySelector('#dtop') || view.dataset.day !== k) {
    if (ink) { ink.destroy(); ink = null; }
    inkDate = null; view.dataset.day = k;
    view.innerHTML = `<div id="dtop"></div><div id="dtext"></div>`;
  }
  $('#dtop').innerHTML = dayTop(k);
  const tlb = view.querySelector('.tl-box'), sc = tlb ? tlb.scrollTop : null;
  $('#dtext').innerHTML = dayText(k);
  const box = view.querySelector('.tl-box');
  if (box) {
    if (sc != null) box.scrollTop = sc; else { const first = view.querySelector('.ev'); const nowl = view.querySelector('.tl-now'); box.scrollTop = Math.max(0, (first ? parseFloat(first.style.top) : nowl ? parseFloat(nowl.style.top) : 150) - 40); }
    bindTimeline(view.querySelector('.sched'), {
      setBusy: b => { schedBusy = b; if (!b && needR) setTimeout(soft, 50); },
      onOpen: id => evSheet(id),
      onNew: t => evSheet(null, t),
      onMove: (id, st, en) => upd('ev:' + id, o => { o.start = st; o.end = en; }),
    });
  }
  if (refocus) { view.querySelector(refocus)?.focus(); refocus = null; }
}
function mountDayInk() {
  const k = key(cur);
  if (ink && inkDate === k) { ink.relayout(); return; }
  if (ink) { ink.destroy(); ink = null; }
  inkDate = k;
  db.getInk('ink:' + k).then(data => {
    if (inkDate !== k || !$('#ink')) return;
    ink = mountInk($('#ink'), { data, dark: isDark, onSave: d => db.put('ink:' + k, d) });
  });
}
function dayText(k) {
  const d = day(k), t = d.tasks || [], dn = t.filter(x => x.done).length;
  const evs = eventsOn(db.list('ev:'), k);
  return `<section class="card c-ol sched"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Розклад</h3><button class="chip" data-a="evnew" data-v="09:00">+ Подія</button></div>
  ${timelineHTML(evs, k, k === key(today()))}
  <div class="legend">${Object.values(CATS).map(c => `<span><i style="background:${c.c}"></i>${c.n}</span>`).join('')}</div></section>
  <section class="card c-bl paper"><h3>Справи${t.length ? ` · ${dn} з ${t.length}` : ''}</h3>
  <ul class="lines">${t.map((x, i) => `<li class="${x.done ? 'done' : ''}"><button class="ck ${x.done ? 'on' : ''}" data-a="tck" data-v="${esc(x.id)}" aria-label="Виконано"></button><input class="ln" data-k="day:${k}" data-p="tasks.${i}.t" value="${esc(x.t)}" aria-label="Справа ${i+1}"><button class="x" data-a="tdel" data-v="${esc(x.id)}" aria-label="Видалити">×</button></li>`).join('')}
  <li class="new"><span class="ck ghost"></span><input class="ln" id="tnew" data-enter="tadd" placeholder="Нова справа…" aria-label="Нова справа"></li></ul>
  ${t.some(x => !x.done) ? '<button data-a="carry" style="margin-top:12px">Перенести невиконане на завтра</button>' : ''}
  <h3>Нотатка дня</h3><textarea class="lined" data-k="day:${k}" data-p="note" placeholder="Як пройшов день, думки…">${esc(d.note)}</textarea>
  </section>`;
}
function dayTop(k) {
  const d = day(k), isT = k === key(today()), w = d.water || 0;
  const open = localStorage.getItem('trk-open') === '1' || innerWidth >= 1100;
  const ex = db.list('exp:').filter(([, e]) => e.date === k), exT = ex.reduce((a, [, e]) => a + e.amt, 0), inT = db.list('inc:').filter(([, e]) => e.date === k).reduce((a, [, e]) => a + e.amt, 0);
  const sum = [d.period ? '<i class="mini" style="background:#9b3349"></i>' : '', d.mood != null ? `<i class="mini" style="background:${MOODS[d.mood].c}"></i>` : '', d.cry === 1 ? '<i class="mini" style="background:#2f5d9e"></i>' : '', w ? w + ' скл.' : '', d.sport || d.sportText || '', d.read ? 'читала' : ''].filter(Boolean).join(' · ');
  return `<div class="dnav"><button data-a="dprev" aria-label="Попередній день">‹</button><div><b>${isT ? 'Сьогодні' : WD[wdi(cur)]}</b><span>${isT ? WD[wdi(cur)].toLowerCase() + ', ' : ''}${cur.getDate()} ${MONG[cur.getMonth()]}</span></div><button data-a="dnext" aria-label="Наступний день">›</button>${isT ? '' : '<button class="today" data-a="dtoday">Сьогодні</button>'}</div>
  <p class="quote">${QUOTES[((Math.floor((parse(k) - new Date(2026, 0, 1)) / 864e5) % QUOTES.length) + QUOTES.length) % QUOTES.length]}</p>
  ${cycleBanner(k)}
  <details class="card trk c-bl" ${open ? 'open' : ''} id="trk"><summary><h3>Трекери дня</h3><span class="sum">${sum || 'натисни, щоб відмітити'}</span></summary>
  <div class="tg">
    <div><div class="tl">Настрій</div><div class="moods">${MOODS.map((m, i) => `<button class="mood ${d.mood === i ? 'on' : ''}" data-a="mood" data-v="${i}" style="--m:${m.c}" aria-label="${m.n}"></button>`).join('')}</div><div class="mname">${d.mood != null ? MOODS[d.mood].n : ''}</div></div>
    <div><div class="tl">Сльози</div><div class="chips c-bl"><button class="chip ${d.cry === 0 ? 'on' : ''}" data-a="cry" data-v="0">Не плакала</button><button class="chip ${d.cry === 1 ? 'on' : ''}" data-a="cry" data-v="1">Плакала</button></div>
      <div class="tl" style="margin-top:12px">Вода · ${w}</div><div class="water">${[...Array(10)].map((_, i) => `<button class="gl ${i < w ? 'on' : ''}" data-a="water" data-v="${i+1}" aria-label="${i+1} склянок"></button>`).join('')}</div></div>
    <div><div class="tl">Їжа</div><div class="chips c-ol"><button class="chip ${d.food === 'home' ? 'on' : ''}" data-a="food" data-v="home">Домашня</button><button class="chip ${d.food === 'del' ? 'on' : ''}" data-a="food" data-v="del">Доставка / кафе</button></div>
      <div class="tl" style="margin-top:12px">Спорт</div><div class="chips c-ol">${SPORTS.map(s => `<button class="chip ${d.sport === s ? 'on' : ''}" data-a="sport" data-v="${s}">${s}</button>`).join('')}</div>
      <input class="soft-in" style="margin-top:8px" data-k="day:${k}" data-p="sportText" data-re value="${esc(d.sportText)}" placeholder="Своє: йога, танці, плавання…" aria-label="Своє тренування">
      ${d.sport || d.sportText ? `<label>Хвилин<input type="number" inputmode="numeric" data-k="day:${k}" data-p="smin" value="${d.smin ?? ''}"></label>` : ''}</div>
    <div><div class="tl">Цикл</div><div class="chips c-bu"><button class="chip ${d.period ? 'on' : ''}" data-a="period" data-v="${k}">${d.period ? 'Менструація ✓' : 'Менструація'}</button></div>
      ${d.period ? `<div class="chips c-bu" style="margin-top:6px">${FLOW.map(([f, l]) => `<button class="chip ${d.flow === f ? 'on' : ''}" data-a="flow" data-v="${f}" data-d="${k}">${l}</button>`).join('')}</div>` : ''}
      <div class="tl" style="margin-top:12px">Самопочуття</div><div class="chips c-bu">${SYMS.map(x => `<button class="chip ${(d.sym || []).includes(x) ? 'on' : ''}" data-a="sym" data-v="${x}" data-d="${k}">${x}</button>`).join('')}</div></div>
    <div><div class="tl">Читання</div><div class="chips c-bu"><button class="chip ${d.read ? 'on' : ''}" data-a="read">${d.read ? 'Читала ✓' : 'Читала сьогодні'}</button></div>
      <div class="row" style="margin-top:6px"><label>Сторінок<input type="number" inputmode="numeric" data-k="day:${k}" data-p="pages" value="${d.pages ?? ''}"></label><label>Хвилин<input type="number" inputmode="numeric" data-k="day:${k}" data-p="mins" value="${d.mins ?? ''}"></label></div></div>
  </div>
  <div class="row" style="margin-top:14px"><span class="mute small">${exT || inT ? [exT ? 'Витрати: ' + money(exT) : '', inT ? 'Дохід: ' + money(inT) : ''].filter(Boolean).join(' · ') : 'Записів про гроші ще немає'}</span><button class="addexp" data-a="expsheet">+ Гроші</button></div>
  </details>
`;
}

const V = {};
/* ---------- Цикл ---------- */
const FLOW = [['l','Слабкі'],['m','Помірні'],['h','Рясні']];
const SYMS = ['Добре','Спазми','Болить живіт','Болить голова','Болить спина','Втома','Здуття','Перепади настрою','Апатія','Дратівливість','Тяга до солодкого','Акне'];
const PHASES = {
  men: { n: 'Менструальна фаза', c: '#9b3349', t: 'Рівень гормонів найнижчий. Енергії часто менше, може хотітися тепла, тиші й відпочинку. Підійдуть легкі прогулянки, розтяжка і більше сну.' },
  fol: { n: 'Фолікулярна фаза', c: '#8c9c4c', t: 'Естроген зростає — у багатьох підіймається енергія й настрій, легше братися за нове, планувати й тренуватися інтенсивніше.' },
  ovu: { n: 'Овуляторна фаза', c: '#d9a640', t: 'Пік енергії для багатьох: більше сил, упевненості й бажання спілкуватися. Добрий час для важливих розмов і активних тренувань.' },
  lut: { n: 'Лютеальна фаза', c: '#7fb4dc', t: 'Зростає прогестерон. Ближче до кінця фази можуть з’являтися втома, апатія, дратівливість, тяга до солодкого — це ПМС. Будь до себе м’якшою.' },
};
const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
function episodes() {
  const ds = db.list('day:').filter(([, o]) => o.period).map(([k]) => k.slice(4)).sort(), eps = [];
  for (const k of ds) { const l = eps[eps.length - 1]; if (l && diffDays(l.end, k) <= 2) l.end = k; else eps.push({ start: k, end: k }); }
  return eps;
}
function cycleInfo() {
  const eps = episodes(), s = settings().cycle || {}, t = key(today());
  const starts = eps.map(e => e.start), diffs = [];
  for (let i = 1; i < starts.length; i++) { const d = diffDays(starts[i-1], starts[i]); if (d >= 15 && d <= 60) diffs.push(d); }
  const l6 = diffs.slice(-6), pl = eps.slice(-6).map(e => diffDays(e.start, e.end) + 1);
  const len = +s.len || (l6.length ? Math.round(l6.reduce((a, b) => a + b) / l6.length) : 28);
  const plen = +s.plen || (pl.length ? Math.round(pl.reduce((a, b) => a + b) / pl.length) : 5);
  const last = starts[starts.length - 1] || null;
  let next = null, until = null;
  if (last) { let n = addD(parse(last), len); while (key(n) < key(addD(today(), -10))) n = addD(n, len); next = key(n); until = diffDays(t, next); }
  const pred = new Set();
  if (next) for (let c = 0; c < 4; c++) for (let i = 0; i < plen; i++) pred.add(key(addD(parse(next), c * len + i)));
  return { eps, len, plen, last, next, until, pred, cycles: diffs.length };
}
function phaseOf(k, ci) {
  const st = ci.eps.map(e => e.start).filter(x => x <= k).pop(); if (!st) return null;
  let dn = diffDays(st, k) + 1; const ep = ci.eps.find(e => e.start === st), t = key(today()), ov = ci.len - 14;
  const mk = (id, d) => ({ id, dn: d, ...PHASES[id] });
  if (day(k).period || k <= ep.end) return mk('men', dn);
  if (dn > ci.len) { if (k <= t) return dn > ci.len + 10 ? null : mk('lut', dn); dn = ((dn - 1) % ci.len) + 1; }
  if (k > t && dn <= ci.plen) return mk('men', dn);
  return mk(dn < ov - 1 ? 'fol' : dn <= ov + 1 ? 'ovu' : 'lut', dn);
}
function cycleBanner(k) {
  if (!db.list('day:').some(([, o]) => o.period)) return '';
  const ci = cycleInfo(), ph = phaseOf(k, ci), isT = k === key(today());
  let msg = '';
  if (isT && ci.until != null && !day(k).period) {
    if (ci.until > 0 && ci.until <= 5) msg = `Менструація приблизно через ${ci.until} ${ci.until === 1 ? 'день' : ci.until < 5 ? 'дні' : 'днів'}`;
    else if (ci.until === 0) msg = 'Менструація може початися сьогодні';
    else if (ci.until < 0 && ci.until >= -10) msg = `За прогнозом менструація мала початися ${-ci.until} дн. тому`;
  }
  if (!ph && !msg) return '';
  return `<a class="cyc-banner" href="#cycle" data-tab="cycle" style="--pc:${ph ? ph.c : '#9b3349'}"><i></i><span>${ph ? `<b>${ph.n}</b> · день циклу ${ph.dn}` : ''}${msg ? `<em>${msg}</em>` : ''}</span></a>`;
}
let cycSel = null;
V.cycle = () => {
  const ci = cycleInfo(), { y, m } = mcur, n = dim(y, m), first = wdi(new Date(y, m, 1)), tk = key(today());
  const sel = cycSel || tk, sd = day(sel), ph = phaseOf(tk, ci);
  let cells = ''; for (let i = 0; i < first; i++) cells += '<span></span>';
  for (let d = 1; d <= n; d++) { const k = key(new Date(y, m, d)), o = day(k), p = phaseOf(k, ci);
    cells += `<button class="cell cc ${k === tk ? 'now' : ''} ${k === sel ? 'sel' : ''} ${o.period ? 'per' : ''} ${!o.period && ci.pred.has(k) ? 'pred' : ''}" data-a="csel" data-v="${k}" ${p && !o.period ? `style="--ph:${p.c}"` : ''} aria-label="${d} ${MONG[m]}"><b>${d}</b>${(o.sym || []).length ? '<i class="sy"></i>' : ''}</button>`; }
  const big = !ci.last ? '<p class="big" style="font-size:24px">Познач перший день менструації</p>' : ph?.id === 'men' && day(tk).period ? `<p class="big">День ${ph.dn}</p><p class="mute small" style="margin:0">менструації</p>` : ci.until > 0 ? `<p class="big">через ${ci.until} <small>${ci.until === 1 ? 'день' : ci.until < 5 ? 'дні' : 'днів'}</small></p><p class="mute small" style="margin:0">наступна менструація · ${fd(ci.next)} (прогноз)</p>` : `<p class="big" style="font-size:26px">${ci.until === 0 ? 'Може початися сьогодні' : 'Затримка за прогнозом: ' + (-ci.until) + ' дн.'}</p>`;
  return `${mnav('цикл')}
  <div class="grid">
  <section class="card c-bu">${big}${ph ? `<div class="phase" style="--pc:${ph.c}"><b>${ph.n}</b> · день циклу ${ph.dn}<p>${ph.t}</p></div>` : ''}</section>
  <section class="card c-bu"><h3>Мій цикл</h3><div class="stats">${stat(ci.len + ' дн.', 'середній цикл')}${stat(ci.plen + ' дн.', 'менструація')}${stat(ci.last ? fd(ci.last) : '—', 'остання почалась')}${stat(ci.eps.length, 'записано')}</div>
  ${[['len', 'Мій цикл', 15, 60], ['plen', 'Менструація', 2, 10]].map(([f, l]) => { const own = settings().cycle?.[f]; return `<div class="stepper"><span>${l}<small>${own ? 'вказала сама' : 'рахується автоматично'}</small></span><button data-a="cstep" data-f="${f}" data-v="-1" aria-label="Менше">−</button><b>${own || ci[f]}<small> дн.</small></b><button data-a="cstep" data-f="${f}" data-v="1" aria-label="Більше">+</button>${own ? `<button class="auto" data-a="creset" data-f="${f}">авто</button>` : ''}</div>`; }).join('')}
  ${ci.next ? '<button data-a="cycics" style="width:100%">Додати нагадування в Календар (за 5 днів)</button>' : ''}</section>
  </div>
  <section class="card c-bu"><h3>Календар</h3><div class="cal">${WS.map(w => `<span class="wh">${w}</span>`).join('')}${cells}</div>
  <div class="legend"><span><i style="background:#9b3349"></i>менструація</span><span><i style="background:transparent;box-shadow:inset 0 0 0 2px #9b3349"></i>прогноз</span>${Object.values(PHASES).slice(1).map(p => `<span><i style="background:${p.c}"></i>${p.n.replace(' фаза', '')}</span>`).join('')}</div></section>
  <section class="card c-bu"><h3>${parse(sel).getDate()} ${MONG[parse(sel).getMonth()]}</h3>
  <div class="chips c-bu"><button class="chip ${sd.period ? 'on' : ''}" data-a="period" data-v="${sel}">${sd.period ? 'Менструація ✓' : 'Позначити менструацію'}</button></div>
  ${sd.period ? `<div class="tl" style="margin-top:12px">Інтенсивність</div><div class="chips c-bu">${FLOW.map(([f, l]) => `<button class="chip ${sd.flow === f ? 'on' : ''}" data-a="flow" data-v="${f}" data-d="${sel}">${l}</button>`).join('')}</div>` : ''}
  <div class="tl" style="margin-top:12px">Самопочуття</div><div class="chips c-bu">${SYMS.map(x => `<button class="chip ${(sd.sym || []).includes(x) ? 'on' : ''}" data-a="sym" data-v="${x}" data-d="${sel}">${x}</button>`).join('')}</div></section>
  ${ci.eps.length ? `<section class="card"><h3>Історія</h3><ul class="list">${ci.eps.slice(-8).reverse().map((e, i, a) => { const nx = ci.eps[ci.eps.indexOf(e) + 1]; return `<li><span>${fd(e.start)}</span><span>менструація ${diffDays(e.start, e.end) + 1} дн.</span><b>${nx ? 'цикл ' + diffDays(e.start, nx.start) + ' дн.' : 'триває'}</b><span></span></li>`; }).join('')}</ul></section>` : ''}
  <p class="mute small">Прогноз і фази — приблизні, у кожної по-різному. Не використовуй їх як метод контрацепції. Якщо біль чи настрій дуже заважають жити — варто розповісти лікарю.</p>`;
};

/* ---------- Тиждень ---------- */
V.week = () => {
  const st = addD(cur, -wdi(cur)), days = [...Array(7)].map((_, i) => addD(st, i)), en = days[6], wk = 'week:' + key(st), w = get(wk) || {};
  const sp = days.filter(d => { const o = day(key(d)); return o.sport || o.sportText; }).length, tk = key(today());
  return `<div class="dnav"><button data-a="wprev" aria-label="Попередній тиждень">‹</button><div><b>Тиждень</b><span>${st.getDate()} ${MONG[st.getMonth()]} – ${en.getDate()} ${MONG[en.getMonth()]}</span></div><button data-a="wnext" aria-label="Наступний тиждень">›</button></div>
  <div class="grid">
  <section class="card"><h3>Фокус тижня</h3><textarea data-k="${wk}" data-p="focus" placeholder="Що головне цього тижня?">${esc(w.focus)}</textarea></section>
  <section class="card c-ol"><h3>Тренування</h3><p class="big">${sp} <small>з 3</small></p>${bar(sp/3)}<p class="mute small" style="margin:0">${sp >= 3 ? 'Ціль тижня виконана!' : sp === 2 ? 'Мінімум є. Ще одне — і буде 3.' : 'Ціль: 2–3 тренування на тиждень.'}</p></section>
  </div>
  <div class="week">${days.map(d => { const k = key(d), o = day(k); return `<button class="wd ${k === tk ? 'now' : ''}" data-a="go" data-v="${k}"><div class="wh"><b>${WS[wdi(d)]}</b><span>${d.getDate()} ${MONG[d.getMonth()]}</span></div>${eventsOn(db.list('ev:'), k).slice(0, 4).map(e => `<div class="wev" style="--ec:${(CATS[e.cat] || CATS.personal).c}">${e.start} ${esc(e.title)}</div>`).join('')}${(o.tasks || []).length ? `<ul class="wtl">${o.tasks.slice(0, 5).map(x => `<li class="${x.done ? 'done' : ''}">${esc(x.t)}</li>`).join('')}${o.tasks.length > 5 ? `<li class="mute">ще ${o.tasks.length - 5}</li>` : ''}</ul>` : ''}<div class="ic">${o.mood != null ? `<i class="mini" style="background:${MOODS[o.mood].c}"></i>` : ''}${o.period ? '<i class="mini" style="background:#9b3349"></i>' : ''}${o.cry === 1 ? '<i class="mini" style="background:#2f5d9e"></i>' : ''}${o.sport || o.sportText || ''}${o.water ? ' · ' + o.water + ' скл.' : ''}</div></button>`; }).join('')}</div>`;
};
function paintThumbs() {
  view.querySelectorAll('canvas[data-thumb]').forEach(c => db.getInk('ink:' + c.dataset.thumb).then(d => { if (!c.isConnected || !d?.pages?.some(p => p.length)) return; c.hidden = false; drawThumb(c, d, isDark()); }));
}

/* ---------- Місяць ---------- */
const mnav = sub => `<div class="dnav"><button data-a="mprev" aria-label="Попередній місяць">‹</button><div><b>${MON[mcur.m]} ${mcur.y}</b><span>${sub}</span></div><button data-a="mnext" aria-label="Наступний місяць">›</button></div>`;
function monthStats(y, m) {
  const mk = mkey(y, m), r = { per: 0, cry: 0, sport: 0, del: 0, pages: 0, mc: MOODS.map(() => 0) };
  for (const [k, o] of db.list('day:' + mk)) { if (o.period) r.per++; if (o.cry === 1) r.cry++; if (o.sport || o.sportText) r.sport++; if (o.food === 'del') r.del++; r.pages += +o.pages || 0; if (o.mood != null) r.mc[o.mood]++; }
  const top = r.mc.indexOf(Math.max(...r.mc)); r.top = Math.max(...r.mc) ? MOODS[top].n : '—';
  r.books = db.list('book:').filter(([, b]) => b.status === 'done' && (b.end || '').startsWith(mk)).length;
  return r;
}
V.month = () => {
  const { y, m } = mcur, n = dim(y, m), first = wdi(new Date(y, m, 1)), mk = 'month:' + mkey(y, m), mo = get(mk) || {}, tk = key(today());
  let cells = ''; for (let i = 0; i < first; i++) cells += '<span></span>';
  for (let d = 1; d <= n; d++) { const k = key(new Date(y, m, d)), o = day(k); cells += `<button class="cell ${k === tk ? 'now' : ''}" data-a="go" data-v="${k}" ${o.mood != null ? `style="--m:${MOODS[o.mood].c}"` : ''} aria-label="${d} ${MONG[m]}"><b>${d}</b><span class="mk">${o.period ? '<i class="pd"></i>' : ''}${eventsOn(db.list('ev:'), k).length ? '<i class="ed"></i>' : ''}${o.cry === 1 ? '<i class="cd"></i>' : ''}${o.sport || o.sportText ? '<i class="sd"></i>' : ''}</span></button>`; }
  const hs = mo.habits || [], s = monthStats(y, m);
  return `${mnav('план і підсумки')}
  <section class="card"><h3>Цілі та важливе</h3><textarea data-k="${mk}" data-p="focus" placeholder="Що хочу встигнути цього місяця, важливі дати…">${esc(mo.focus)}</textarea></section>
  <section class="card c-bl"><h3>Календар настрою</h3><div class="cal">${WS.map(w => `<span class="wh">${w}</span>`).join('')}${cells}</div>
  <div class="legend"><span>Колір — настрій</span><span><i class="pd" style="width:9px;height:9px"></i>менструація</span><span><i class="ed" style="width:9px;height:9px"></i>є події</span><span><i class="cd" style="width:9px;height:9px"></i>плакала</span><span><i class="sd" style="width:9px;height:9px;border-radius:2px"></i>спорт</span></div></section>
  <section class="card c-ol"><h3>Трекер звичок</h3>
  ${hs.length ? '' : '<p class="mute small" style="margin:0">Додай звичку і зафарбовуй кружечок за кожен день, коли вона була.</p>'}
  ${hs.map((h, i) => `<div class="habit"><div class="row"><input data-k="${mk}" data-p="habits.${i}.name" value="${esc(h.name)}" placeholder="Назва звички" aria-label="Назва звички"><span class="mute small">${(h.done || []).length}/${n}</span><button class="x" data-a="hdel" data-v="${i}" aria-label="Видалити звичку">×</button></div>
  <div class="cirs">${[...Array(n)].map((_, d) => `<button class="cir ${(h.done || []).includes(d+1) ? 'on' : ''}" data-a="hday" data-h="${i}" data-v="${d+1}" aria-label="${d+1} ${MONG[m]}">${d+1}</button>`).join('')}</div></div>`).join('')}
  <div class="row" style="margin-top:12px"><button class="pri" data-a="hadd">+ Звичка</button>${hs.length ? '' : '<button data-a="hcopy">Взяти з минулого місяця</button>'}</div></section>
  <section class="card c-bu"><h3>Рефлексія місяця</h3><div class="stats">${stat(s.per, 'днів менструації')}${stat(s.cry, 'днів плакала')}${stat(s.sport, 'тренувань')}${stat(s.books, 'книжок')}${stat(s.pages, 'сторінок')}${stat(s.del, 'днів доставки')}${stat(s.top, 'найчастіший настрій')}</div>
  ${QUEST.map((q, i) => `<label>${q}<textarea data-k="${mk}" data-p="refl.${i}">${esc(mo.refl?.[i])}</textarea></label>`).join('')}</section>`;
};

/* ---------- Гроші ---------- */
V.money = () => {
  const { y, m } = mcur, mk = mkey(y, m), cs = cats(), s = settings();
  const list = db.list('exp:').filter(([, e]) => (e.date || '').startsWith(mk)).sort((a, b) => b[1].date.localeCompare(a[1].date));
  const by = {}; list.forEach(([, e]) => by[e.cat] = (by[e.cat] || 0) + e.amt);
  const total = list.reduce((a, [, e]) => a + e.amt, 0), lim = cs.reduce((a, c) => a + (+c.limit || 0), 0);
  const incs = db.list('inc:').filter(([, e]) => (e.date || '').startsWith(mk)).sort((a, b) => b[1].date.localeCompare(a[1].date)), incT = incs.reduce((a, [, e]) => a + e.amt, 0);
  const saves = db.list('save:').sort((a, b) => (b[1].date || '').localeCompare(a[1].date || ''));
  const saved = saves.reduce((a, [, x]) => a + (+x.amt || 0), 0), tgt = +s.saveTarget || 0;
  return `${mnav('фінанси')}
  <section class="card c-ol"><h3>Баланс місяця</h3><div class="stats">${stat(money(incT), 'дохід')}${stat(money(total), 'витрати')}${stat((incT - total < 0 ? '−' : '') + money(Math.abs(incT - total)), 'залишок')}</div>
  <div class="row" style="margin-top:12px"><button class="pri" data-a="expsheet" data-v="exp">+ Витрата</button><button data-a="expsheet" data-v="inc">+ Дохід</button></div></section>
  <div class="grid">
  <section class="card c-bu"><h3>Витрачено</h3><p class="big">${money(total)}</p>${lim ? bar(total/lim, total > lim) + `<p class="mute small" style="margin:0">Бюджет ${money(lim)} · ${total > lim ? 'перевищено на ' + money(total - lim) : 'залишилось ' + money(lim - total)}</p>` : '<p class="mute small">Впиши ліміти в категоріях нижче.</p>'}
</section>
  <section class="card c-ol"><h3>Накопичення</h3><p class="big">${money(saved)}${tgt ? ` <small>з ${money(tgt)}</small>` : ''}</p>${tgt ? bar(saved/tgt) + `<p class="mute small" style="margin:0">${saved >= tgt ? 'Ціль досягнута!' : Math.floor(saved/tgt*100) + '% · лишилося ' + money(tgt - saved)}</p>` : ''}
  <div class="row" style="margin-top:6px"><label>На що збираю<input data-k="settings" data-p="saveName" value="${esc(s.saveName)}" placeholder="Наприклад, машина"></label><label>Сума, грн<input type="number" inputmode="decimal" data-k="settings" data-p="saveTarget" data-re value="${s.saveTarget ?? ''}"></label></div>
  <div class="row" style="margin-top:10px"><input id="samt" type="number" inputmode="decimal" placeholder="Відклала, грн" aria-label="Сума"><button class="pri" data-a="sadd">Додати</button></div>
  <p class="mute small">Взяла з накопичень — впиши суму з мінусом.</p>
  ${saves.length ? `<ul class="list">${saves.slice(0, 6).map(([id, x]) => `<li><span>${fd(x.date)}</span><span></span><b>${x.amt > 0 ? '+' : ''}${money(x.amt)}</b><button class="x" data-a="sdel" data-v="${esc(id)}" aria-label="Видалити">×</button></li>`).join('')}</ul>` : ''}</section>
  </div>
  <section class="card c-bu"><h3>Категорії та ліміти</h3>${cs.map((c, i) => { const sp = by[c.name] || 0, l = +c.limit || 0; return `<div style="margin-bottom:12px"><div class="row" style="justify-content:space-between"><b style="font-weight:500">${esc(c.name)}</b><span class="mute small">${money(sp)}${l ? ' з ' + money(l) : ''}</span></div>${l ? bar(sp/l, sp > l) : ''}<div class="row"><span class="mute small">Ліміт</span><input style="max-width:140px;min-height:38px;padding:6px 10px" type="number" inputmode="decimal" data-k="settings" data-p="cats.${i}.limit" data-re value="${l || ''}" placeholder="без ліміту"></div></div>`; }).join('')}</section>
  <section class="card c-ol"><h3>Доходи місяця</h3>${incs.length ? `<ul class="list">${incs.map(([id, e]) => `<li><span>${fd(e.date)}</span><span>${esc(e.cat)}${e.note ? ' · ' + esc(e.note) : ''}</span><b>+${money(e.amt)}</b><button class="x" data-a="incdel" data-v="${esc(id.replace(/^inc:/, ''))}" aria-label="Видалити">×</button></li>`).join('')}</ul>` : '<p class="mute small" style="margin:0">Ще немає записів.</p>'}</section>
  <section class="card c-bu"><h3>Усі витрати місяця</h3>${list.length ? `<ul class="list">${list.map(([id, e]) => `<li><span>${fd(e.date)}</span><span>${esc(e.cat)}${e.note ? ' · ' + esc(e.note) : ''}</span><b>${money(e.amt)}</b><button class="x" data-a="edel" data-v="${esc(id)}" aria-label="Видалити">×</button></li>`).join('')}</ul>` : '<p class="mute small" style="margin:0">Ще немає записів.</p>'}</section>`;
};
async function inkViewer(k, start) {
  const d = await db.getInk('ink:' + k); if (!d) return;
  const sh = $('#sheet');
  sh.innerHTML = `<div class="pane viewer" role="dialog" aria-label="Рукописні сторінки"><div class="row" style="justify-content:space-between;margin-bottom:10px"><h3 style="margin:0">${cur.getDate()} ${MONG[cur.getMonth()]} · від руки</h3><button data-x="cancel">Закрити</button></div>
  <div class="vpages">${d.pages.map((p, i) => p.length ? `<canvas data-p="${i}"></canvas>` : '').join('')}</div></div>`;
  sh.hidden = false;
  sh.querySelectorAll('canvas').forEach(c => drawThumb(c, d, isDark(), +c.dataset.p));
  sh.querySelector(`canvas[data-p="${start}"]`)?.scrollIntoView();
  sh.onclick = e => { if (e.target === sh || e.target.dataset.x === 'cancel') sh.hidden = true; };
}
function evSheet(id, start) {
  const k = key(cur), e0 = id ? get('ev:' + id) : null;
  const e = e0 ? structuredClone(e0) : { date: k, start: start || '09:00', end: fromMin(toMin(start || '09:00') + 60), title: '', cat: localStorage.getItem('last-cat') || 'online', repeat: '', remind: '10', note: '' };
  const sh = $('#sheet');
  sh.innerHTML = `<div class="pane" role="dialog" aria-label="Подія"><h3>${id ? 'Подія' : 'Нова подія'}</h3>
  <input id="et" value="${esc(e.title)}" placeholder="Назва: урок, зустріч, лікар…" aria-label="Назва">
  <div class="chips" style="margin:10px 0">${Object.entries(CATS).map(([c, v]) => `<button class="chip ecat ${e.cat === c ? 'on' : ''}" data-cat="${c}" style="--c:${v.c}">${v.n}</button>`).join('')}</div>
  <div class="row"><label>Дата<input id="ed" type="date" value="${e.date}"></label><label>Початок<button class="tbtn" id="es" data-t="${e.start}">${e.start}</button></label><label>Кінець<button class="tbtn" id="ee" data-t="${e.end}">${e.end}</button></label></div>
  <div class="row" style="margin-top:8px"><label>Повтор<select id="er">${Object.entries(REPEAT).map(([v, l]) => `<option value="${v}" ${(e.repeat || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label>Нагадування<select id="em">${Object.entries(REMIND).map(([v, l]) => `<option value="${v}" ${String(e.remind ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
  <label>Нотатка<input id="en" value="${esc(e.note)}" placeholder="Посилання на урок, кабінет…"></label>
  <div class="row" style="margin-top:12px"><button class="pri" data-x="save">Зберегти</button><button data-x="cancel">Скасувати</button>${id ? '<button data-x="ics">У Календар</button><button data-x="del" class="danger">Видалити</button>' : ''}</div>
  ${id && e.repeat ? '<p class="mute small" style="margin:8px 0 0">Подія повторюється. «Видалити» запропонує прибрати тільки цей день або всю серію.</p>' : ''}</div>`;
  sh.hidden = false; if (!id) setTimeout(() => $('#et').focus(), 50);
  const read = () => ({ ...e, title: $('#et').value.trim(), cat: sh.querySelector('.ecat.on')?.dataset.cat || 'personal', date: $('#ed').value || k, start: $('#es').dataset.t || '09:00', end: $('#ee').dataset.t || '10:00', repeat: $('#er').value, remind: $('#em').value, note: $('#en').value.trim() });
  sh.onclick = ev => {
    const tb = ev.target.closest('.tbtn'); if (tb) { wheelPick(tb, t => { if (tb.id === 'es') { const dur = toMin($('#ee').dataset.t) - toMin(tb.dataset.t); const ne = fromMin(toMin(t) + Math.max(dur, 15)); $('#ee').dataset.t = ne; $('#ee').textContent = ne; } tb.dataset.t = t; tb.textContent = t; }); return; }
    if (ev.target.closest('.wheel-pop')) return;
    const c = ev.target.closest('.ecat'); if (c) { sh.querySelectorAll('.ecat').forEach(b => b.classList.toggle('on', b === c)); return; }
    const x = ev.target.dataset.x;
    if (ev.target === sh || x === 'cancel') { sh.hidden = true; if (needR) render(); return; }
    if (x === 'save') {
      const n = read(); if (!n.title) { toast('Впиши назву'); return; }
      if (toMin(n.end) <= toMin(n.start)) n.end = fromMin(toMin(n.start) + 60);
      localStorage.setItem('last-cat', n.cat);
      db.put('ev:' + (id || nid()), n); sh.hidden = true; toast('Збережено'); render();
    }
    if (x === 'ics') { openIcs(icsEvent({ ...read(), id }), 'podiya'); }
    if (x === 'del') {
      if (e.repeat && !ev.target.dataset.step) { ev.target.dataset.step = 1; ev.target.outerHTML = '<button data-x="delone">Лише цей день</button><button data-x="delall" class="danger">Усю серію</button>'; return; }
      if (!e.repeat && !sure(ev.target)) return;
      db.put('ev:' + id, null); sh.hidden = true; render();
    }
    if (x === 'delone') { upd('ev:' + id, o => { o.skip = [...(o.skip || []), k]; }, false); sh.hidden = true; render(); }
    if (x === 'delall') { db.put('ev:' + id, null); sh.hidden = true; render(); }
  };
}
// нагадування, поки програма відкрита
function checkReminders() {
  const now = new Date(), k = key(today()), nm = now.getHours() * 60 + now.getMinutes();
  const tom = key(addD(today(), 1));
  for (const [dk, base] of [[k, 0], [tom, 1440]]) for (const e of eventsOn(db.list('ev:'), dk)) {
    if (e.remind === '' || e.remind == null) continue;
    const at = base + toMin(e.start) - +e.remind, tag = 'rem:' + e.id + ':' + dk;
    if (nm >= at && nm < at + 2 && !sessionStorage.getItem(tag)) {
      sessionStorage.setItem(tag, 1);
      const txt = `${e.title} · ${e.start}`;
      showAlarm(e, dk);
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Мій планер', { body: txt, icon: 'icons/icon-192.png', requireInteraction: true }); } catch (err) {}
    }
  }
}
// велике вікно нагадування зі звуком
let actx = null;
addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) {} }, { once: false, passive: true });
function chime() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume();
    [[880, 0], [1318.5, .18], [1760, .36]].forEach(([f, t]) => {
      const o = actx.createOscillator(), g = actx.createGain(), s = actx.currentTime + t;
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.18, s + .02); g.gain.exponentialRampToValueAtTime(.001, s + .9);
      o.start(s); o.stop(s + 1);
    });
  } catch (e) {}
}
function showAlarm(e, dk) {
  let box = $('#alarm');
  if (!box) { box = document.createElement('div'); box.id = 'alarm'; document.body.appendChild(box); }
  const c = (CATS[e.cat] || CATS.personal);
  box.innerHTML = `<div class="al-card" role="alertdialog" aria-label="Нагадування" style="--ec:${c.c}"><div class="al-ring"><svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/></svg></div>
    <div class="k">Нагадування · ${c.n}</div><h2>${esc(e.title)}</h2><p class="al-time">${dk === key(today()) ? 'Сьогодні' : 'Завтра'} о ${e.start}${e.note ? '<br><span class="mute small">' + esc(e.note) + '</span>' : ''}</p>
    <div class="row"><button data-al="snooze">Через 10 хв</button><button class="pri" data-al="close">Закрити</button></div></div>`;
  box.hidden = false; chime();
  box.onclick = ev => {
    const a = ev.target.dataset.al; if (!a) return;
    if (a === 'snooze') { const at = Date.now() + 10 * 60000; setTimeout(() => showAlarm(e, dk), at - Date.now()); }
    box.hidden = true;
  };
}

setInterval(checkReminders, 30000);
const INCATS = ['Зарплата', 'Підробіток', 'Репетиторство', 'Подарунок', 'Інше'];
function expSheet(kind = 'exp') {
  const sh = $('#sheet'), k = key(cur);
  const dflt = tab === 'money' && !(mcur.y === today().getFullYear() && mcur.m === today().getMonth()) ? key(new Date(mcur.y, mcur.m, 1)) : (tab === 'day' ? k : key(today()));
  const draw = () => {
    const list = kind === 'inc' ? INCATS : cats().map(c => c.name);
    sh.innerHTML = `<div class="pane" role="dialog" aria-label="Гроші"><div class="seg" style="margin-bottom:12px"><button class="${kind === 'exp' ? 'on' : ''}" data-kind="exp">Витрата</button><button class="${kind === 'inc' ? 'on' : ''}" data-kind="inc">Дохід</button></div>
    <input id="eamt" type="number" inputmode="decimal" placeholder="Сума, грн" aria-label="Сума">
    <div class="chips" style="margin:10px 0">${list.map((c, i) => `<button class="chip ${i ? '' : 'on'}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <input id="enote" placeholder="${kind === 'inc' ? 'Звідки (необов’язково)' : 'На що (необов’язково)'}" aria-label="Нотатка">
    <div class="row" style="margin-top:10px"><input id="edate" type="date" value="${dflt}" aria-label="Дата"><button data-x="cancel">Скасувати</button><button class="pri" data-x="ok">Додати</button></div></div>`;
    setTimeout(() => $('#eamt')?.focus(), 50);
  };
  draw(); sh.hidden = false;
  sh.onclick = e => {
    const kb = e.target.closest('[data-kind]'); if (kb) { kind = kb.dataset.kind; draw(); return; }
    const c = e.target.closest('[data-cat]'); if (c) { sh.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('on', b === c)); return; }
    if (e.target === sh || e.target.dataset.x === 'cancel') { sh.hidden = true; return; }
    if (e.target.dataset.x === 'ok') {
      const a = parseFloat(($('#eamt').value || '').replace(',', '.')); if (!(a > 0)) { toast('Впиши суму'); return; }
      db.put((kind === 'inc' ? 'inc:' : 'exp:') + nid(), { date: $('#edate').value || k, amt: a, cat: sh.querySelector('[data-cat].on')?.dataset.cat || 'Інше', note: $('#enote').value.trim() });
      sh.hidden = true; toast(kind === 'inc' ? 'Дохід додано' : 'Витрату додано'); render();
    }
  };
}
// барабан для вибору часу
function wheelPick(btn, onDone) {
  const pane = btn.closest('.pane'); pane.querySelector('.wheel-pop')?.remove();
  const [h0, m0] = btn.dataset.t.split(':').map(Number), IH = 44, R = 7;
  const H = [...Array(24)].map((_, i) => String(i).padStart(2, '0')), M = [...Array(12)].map((_, i) => String(i * 5).padStart(2, '0'));
  const col = (arr, id) => `<div class="wcol" id="${id}">${Array(R).fill(arr).flat().map(x => `<div>${x}</div>`).join('')}</div>`;
  const pop = document.createElement('div'); pop.className = 'wheel-pop';
  pop.innerHTML = `<div class="wtitle">${btn.id === 'es' ? 'Початок' : 'Кінець'}</div><div class="wheel"><div class="wband"></div>${col(H, 'wh')}<span class="wsep">:</span>${col(M, 'wm')}</div><div class="row"><button data-w="cancel">Скасувати</button><button class="pri" data-w="ok">Готово</button></div>`;
  pane.appendChild(pop);
  const setup = (el, arr, val) => {
    const mid = Math.floor(R / 2) * arr.length;
    el.scrollTop = (mid + val) * IH;
    let t; el.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => {
      let i = Math.round(el.scrollTop / IH);
      if (i < arr.length * 2 || i > arr.length * (R - 2)) { i = mid + (i % arr.length); el.scrollTop = i * IH; }
      el.querySelectorAll('div').forEach((d, j) => d.classList.toggle('on', j === i));
    }, 90); });
    el.querySelectorAll('div')[mid + val].classList.add('on');
    el.addEventListener('click', e => { const d = e.target.closest('div'); if (!d || d === el) return; const j = [...el.children].indexOf(d); el.scrollTo({ top: j * IH, behavior: 'smooth' }); });
  };
  const wh = pop.querySelector('#wh'), wm = pop.querySelector('#wm');
  setup(wh, H, h0); setup(wm, M, Math.round(m0 / 5) % 12);
  pop.addEventListener('click', e => {
    const w = e.target.dataset.w; if (!w) return;
    if (w === 'ok') { const hv = H[Math.round(wh.scrollTop / IH) % 24], mv = M[Math.round(wm.scrollTop / IH) % 12]; onDone(hv + ':' + mv); }
    pop.remove();
  });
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
  const y = mcur.y; let mood = '', cry = '', per = ''; let pd = 0; const mc = MOODS.map(() => 0), cc = [0, 0], sport = {}; let rd = 0, pages = 0, home = 0, del = 0;
  for (let m = 0; m < 12; m++) { const n = dim(y, m); mood += `<span>${MS[m]}</span>`; cry += `<span>${MS[m]}</span>`; per += `<span>${MS[m]}</span>`;
    for (let d = 1; d <= 31; d++) { if (d > n) { mood += '<i class="no"></i>'; cry += '<i class="no"></i>'; per += '<i class="no"></i>'; continue; }
      const o = day(key(new Date(y, m, d)));
      mood += `<i${o.mood != null ? ` style="background:${MOODS[o.mood].c}"` : ''}></i>`; cry += `<i${o.cry != null ? ` style="background:${CRY[o.cry]}"` : ''}></i>`;
      per += `<i${o.period ? ' style="background:#9b3349"' : ''}></i>`; if (o.period) pd++; if (o.mood != null) mc[o.mood]++; if (o.cry != null) cc[o.cry]++; { const sk = o.sport || (o.sportText ? 'Інше' : null); if (sk) sport[sk] = (sport[sk] || 0) + 1; }
      if (o.read || o.pages) rd++; pages += +o.pages || 0; if (o.food === 'home') home++; if (o.food === 'del') del++; } }
  const books = db.list('book:').filter(([, b]) => b.status === 'done' && (b.end || '').startsWith(y)).length;
  const mon = [...Array(12)].map((_, m) => db.list('exp:').filter(([, e]) => (e.date || '').startsWith(mkey(y, m))).reduce((a, [, e]) => a + e.amt, 0));
  const mx = Math.max(...mon, 1), spT = Object.values(sport).reduce((a, b) => a + b, 0);
  return `<div class="dnav"><button data-a="yprev">‹</button><div><b>Мій рік ${y}</b><span>мозаїки і цифри</span></div><button data-a="ynext">›</button></div>
  <section class="card c-bl"><h3>Настрій року</h3><div class="mos">${mood}</div><div class="legend">${MOODS.map((x, i) => `<span><i style="background:${x.c}"></i>${x.n} · ${mc[i]}</span>`).join('')}</div></section>
  <section class="card c-bl"><h3>Сльози</h3><div class="mos">${cry}</div><div class="legend"><span><i style="background:${CRY[0]}"></i>не плакала · ${cc[0]}</span><span><i style="background:${CRY[1]}"></i>плакала · ${cc[1]}</span></div></section>
  <section class="card c-bu"><h3>Цикл</h3><div class="mos">${per}</div><div class="legend"><span><i style="background:#9b3349"></i>днів менструації · ${pd}</span></div></section>
  <section class="card c-ol"><h3>Рік у цифрах</h3><div class="stats">${stat(books, 'книжок')}${stat(rd, 'днів читання')}${stat(pages, 'сторінок')}${stat(spT, 'тренувань')}${SPORTS.map(s => stat(sport[s] || 0, s.toLowerCase())).join('')}${stat(home, 'днів домашньої їжі')}${stat(del, 'днів доставки')}${stat(money(db.list('inc:').filter(([, e]) => (e.date || '').startsWith(y + '-')).reduce((a, [, e]) => a + e.amt, 0)), 'дохід')}${stat(money(mon.reduce((a, b) => a + b, 0)), 'витрачено')}</div></section>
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
const notifBtn = () => ('Notification' in window) ? `<h3 style="margin-top:20px">Сповіщення</h3><p class="mute small" style="margin:0 0 8px">${Notification.permission === 'granted' ? 'Увімкнено на цьому пристрої (поки програма відкрита).' : 'Нагадування про події, поки програма відкрита. Щоб нагадування приходили завжди — додавай події в Календар кнопкою в події.'}</p>${Notification.permission === 'granted' ? '' : '<button data-a="notif">Увімкнути сповіщення</button>'}` : '';
const backup = () => notifBtn() + `<h3 style="margin-top:20px">Резервна копія</h3><p class="mute small" style="margin:0 0 8px">Збережи всі записи файлом — про всяк випадок.</p><button data-a="export">Завантажити копію</button>`;

/* ---------- події ---------- */
view.addEventListener('click', async e => {
  const t = e.target.closest('a[data-tab]'); if (t) { e.preventDefault(); setTab(t.dataset.tab); return; }
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v, k = key(cur), mk = 'month:' + mkey(mcur.y, mcur.m);
  const A = actions(b, a, v, k, mk);
  A[a]?.();
});
const ACT = new Proxy({}, { get: (_, n) => () => { const k = key(cur), mk = 'month:' + mkey(mcur.y, mcur.m); actions(null, n, null, k, mk)[n]?.(); } });
function actions(b, a, v, k, mk) {
  return {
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
    expsheet: () => expSheet(v === 'inc' ? 'inc' : 'exp'),
    period: () => upd('day:' + v, o => { o.period = !o.period; if (!o.period) delete o.flow; }),
    flow: () => upd('day:' + b.dataset.d, o => { o.flow = o.flow === v ? null : v; }),
    sym: () => upd('day:' + b.dataset.d, o => { const s = o.sym || []; o.sym = s.includes(v) ? s.filter(x => x !== v) : [...s, v]; }),
    csel: () => { cycSel = v; render(); },
    cstep: () => { const ci = cycleInfo(), f = b.dataset.f, lim = f === 'len' ? [15, 60] : [2, 10]; upd('settings', o => { o.cycle = o.cycle || {}; o.cycle[f] = Math.max(lim[0], Math.min(lim[1], (+o.cycle[f] || ci[f]) + +v)); }); },
    creset: () => upd('settings', o => { if (o.cycle) delete o.cycle[b.dataset.f]; }),
    incdel: () => { if (sure(b)) { db.put('inc:' + v, null); render(); } },
    cycics: () => { const ci = cycleInfo(); if (ci.next) openIcs(icsAllDay('cycle-' + ci.next, ci.next, 'Менструація (прогноз)', 5), 'cykl'); },
    evnew: () => evSheet(null, v),
    notif: async () => { try { await Notification.requestPermission(); } catch (e) {} render(); },
    inkview: () => inkViewer(k, +v),
    tadd: () => { const inp = $('#tnew'), t = inp.value.trim(); if (!t) return; inp.value = ''; const tag = 'p'; refocus = '#tnew'; upd('day:' + k, o => { (o.tasks = o.tasks || []).push({ id: nid(), t, done: false, tag }); }); },
    tck: () => upd('day:' + k, o => { const x = (o.tasks || []).find(x => x.id === v); if (x) x.done = !x.done; }),
    ttag: () => upd('day:' + k, o => { const x = (o.tasks || []).find(x => x.id === v); if (x) x.tag = x.tag === 'w' ? 'p' : 'w'; }),
    tdel: () => upd('day:' + k, o => { o.tasks = (o.tasks || []).filter(x => x.id !== v); }),
    carry: () => { const un = (day(k).tasks || []).filter(x => !x.done); if (!un.length) return; const nk = key(addD(cur, 1)); upd('day:' + nk, o => { o.tasks = [...(o.tasks || []), ...un]; }, false); upd('day:' + k, o => { o.tasks = (o.tasks || []).filter(x => x.done); }); toast('Перенесено: ' + un.length); },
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
}
view.addEventListener('change', e => { if (e.target.id === 'tnew' && e.target.value.trim()) ACT.tadd(); });
view.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.enter) { e.preventDefault(); ACT[e.target.dataset.enter]?.(); } });
view.addEventListener('toggle', e => { if (e.target.id === 'inkbox') { localStorage.setItem('ink-open', e.target.open ? '1' : '0'); if (e.target.open) mountDayInk(); return; } if (e.target.id === 'trk') { localStorage.setItem('trk-open', e.target.open ? '1' : '0'); ink?.relayout(); } }, true);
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
