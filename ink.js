// Рукописна сторінка для Apple Pencil (і пальця на iPhone).
// Сторінка має логічний розмір 1000 × 1300, тому однаково виглядає на телефоні й планшеті.
export const PW = 1000, PH = 1300;
const LINE = 56;
const COLORS = [
  { c: '#2f2e2c', n: 'Графіт' }, { c: '#3b7db6', n: 'Блакитний' },
  { c: '#7d2337', n: 'Бургунді' }, { c: '#66763a', n: 'Оливковий' },
];
const HL = '#f2d35b';

export function drawBackground(ctx, s, page, dark) {
  const line = dark ? '#3b3833' : '#e8e0c9', box = dark ? '#6b665d' : '#bdb5a2', txt = dark ? '#a59f93' : '#8a857c';
  ctx.save(); ctx.scale(s, s);
  ctx.lineWidth = 1.4; ctx.strokeStyle = line;
  ctx.font = 'italic 30px Lora, Georgia, serif'; ctx.fillStyle = txt;
  const rule = (y0, y1, boxes) => {
    for (let y = y0; y <= y1; y += LINE) {
      ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(PW - 40, y); ctx.stroke();
      if (boxes) { ctx.strokeStyle = box; ctx.strokeRect(48, y - 36, 24, 24); ctx.strokeStyle = line; }
    }
  };
  if (page === 0) {
    ctx.fillText('Справи', 44, 58);
    rule(130, 130 + LINE * 13, true);
    ctx.fillText('Нотатка дня', 44, 960);
    rule(1020, PH - 40, false);
  } else {
    ctx.fillText('Сторінка ' + (page + 1), 44, 58);
    rule(130, PH - 40, false);
  }
  ctx.restore();
}

export function drawStroke(ctx, st, s) {
  const p = st.p; if (p.length < 3) return;
  ctx.save(); ctx.scale(s, s); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (st.h) {
    ctx.globalAlpha = .38; ctx.strokeStyle = HL; ctx.lineWidth = 26;
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 3; i < p.length; i += 3) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  } else {
    ctx.strokeStyle = st.c;
    if (p.length === 3) { ctx.fillStyle = st.c; ctx.beginPath(); ctx.arc(p[0], p[1], st.w * .6, 0, 7); ctx.fill(); }
    for (let i = 3; i < p.length; i += 3) {
      ctx.lineWidth = st.w * (.45 + p[i + 2] * 1.1);
      ctx.beginPath(); ctx.moveTo(p[i - 3], p[i - 2]);
      const mx = (p[i - 3] + p[i]) / 2, my = (p[i - 2] + p[i + 1]) / 2;
      ctx.quadraticCurveTo(p[i - 3], p[i - 2], mx, my); ctx.lineTo(p[i], p[i + 1]);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Мініатюра сторінки (для огляду тижня)
export function drawThumb(canvas, data, dark) {
  const dpr = devicePixelRatio || 1, w = canvas.clientWidth || 120, s = w / PW;
  canvas.width = w * dpr; canvas.height = w * PH / PW * dpr;
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBackground(ctx, s, 0, dark);
  for (const st of (data?.pages?.[0] || [])) drawStroke(ctx, st, s);
}

export function mountInk(host, { data, onSave, dark }) {
  data = data && Array.isArray(data.pages) ? structuredClone(data) : { pages: [[]] };
  let page = 0, tool = 'pen', color = COLORS[0].c, thick = false, penSeen = false;
  let finger = localStorage.getItem('ink-finger') || 'auto'; // auto | draw | off
  const undo = [];
  let cur = null, saveT = null, scale = 1;

  host.innerHTML = `
  <div class="ink-bar" role="toolbar" aria-label="Інструменти">
    ${COLORS.map((c, i) => `<button class="ink-c ${i ? '' : 'on'}" data-c="${c.c}" style="--dot:${c.c}" aria-label="${c.n}"></button>`).join('')}
    <button class="ink-t" data-t="hl" aria-label="Маркер"><svg viewBox="0 0 24 24"><path d="M4 20h7M14.5 4.5l5 5L10 19H5v-5z"/></svg></button>
    <button class="ink-t" data-t="er" aria-label="Гумка"><svg viewBox="0 0 24 24"><path d="M8 20h12M5 14l8-8 6 6-8 8H8z"/></svg></button>
    <button class="ink-t" data-t="w" aria-label="Товщина лінії"><svg viewBox="0 0 24 24"><path d="M4 8h16" stroke-width="1.5"/><path d="M4 15h16" stroke-width="3.5"/></svg></button>
    <button class="ink-t" data-t="undo" aria-label="Скасувати"><svg viewBox="0 0 24 24"><path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12"/></svg></button>
    <button class="ink-t" data-t="finger" aria-label="Палець"><span></span></button>
    <span class="ink-sp"></span>
    <button class="ink-t" data-t="prev" aria-label="Попередня сторінка">‹</button>
    <span class="ink-pg"></span>
    <button class="ink-t" data-t="next" aria-label="Наступна сторінка">›</button>
    <button class="ink-t" data-t="add" aria-label="Додати сторінку">+</button>
    <button class="ink-t" data-t="clear" aria-label="Очистити сторінку"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg></button>
  </div>
  <div class="ink-paper"><canvas class="ink-bg"></canvas><canvas class="ink-fg"></canvas></div>`;
  const bar = host.querySelector('.ink-bar'), paper = host.querySelector('.ink-paper');
  const bg = host.querySelector('.ink-bg'), fg = host.querySelector('.ink-fg');
  const bctx = bg.getContext('2d'), fctx = fg.getContext('2d');

  const strokes = () => data.pages[page];
  const fingerDraws = () => finger === 'draw' || (finger === 'auto' && !penSeen);

  function layout() {
    const top = paper.getBoundingClientRect().top;
    const nav = document.querySelector('.tabbar')?.offsetHeight || 0;
    const availH = Math.max(innerHeight - top - nav - 14, 420);
    const availW = host.clientWidth;
    scale = Math.min(availW / PW, availH / PH);
    const w = Math.floor(PW * scale), h = Math.floor(PH * scale), dpr = devicePixelRatio || 1;
    for (const c of [bg, fg]) { c.width = w * dpr; c.height = h * dpr; c.style.width = w + 'px'; c.style.height = h + 'px'; }
    paper.style.width = w + 'px'; paper.style.height = h + 'px';
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0); fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bctx.clearRect(0, 0, w, h); drawBackground(bctx, scale, page, dark());
    redraw();
  }
  function redraw() {
    fctx.clearRect(0, 0, fg.width, fg.height);
    for (const s of strokes()) drawStroke(fctx, s, scale);
  }
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => onSave(structuredClone(data)), 700);
  }
  function ui() {
    bar.querySelectorAll('.ink-c').forEach(b => b.classList.toggle('on', tool === 'pen' && b.dataset.c === color));
    bar.querySelector('[data-t=hl]').classList.toggle('on', tool === 'hl');
    bar.querySelector('[data-t=er]').classList.toggle('on', tool === 'er');
    bar.querySelector('[data-t=w]').classList.toggle('on', thick);
    const f = bar.querySelector('[data-t=finger]');
    f.querySelector('span').textContent = fingerDraws() ? 'Палець пише' : 'Палець не пише';
    f.classList.toggle('on', fingerDraws());
    bar.querySelector('.ink-pg').textContent = `${page + 1}/${data.pages.length}`;
  }

  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { tool = 'pen'; color = b.dataset.c; }
    const t = b.dataset.t;
    if (t === 'hl') tool = tool === 'hl' ? 'pen' : 'hl';
    if (t === 'er') tool = tool === 'er' ? 'pen' : 'er';
    if (t === 'w') thick = !thick;
    if (t === 'finger') { finger = fingerDraws() ? 'off' : 'draw'; localStorage.setItem('ink-finger', finger); }
    if (t === 'undo') {
      const a = undo.pop();
      if (a && a.page === page) {
        if (a.type === 'add') strokes().pop();
        if (a.type === 'erase') a.items.sort((x, y) => x.i - y.i).forEach(it => strokes().splice(it.i, 0, it.s));
        if (a.type === 'clear') data.pages[page] = a.all;
        redraw(); save();
      } else if (a) undo.push(a);
    }
    if (t === 'prev' && page > 0) { page--; layout(); }
    if (t === 'next' && page < data.pages.length - 1) { page++; layout(); }
    if (t === 'add') { data.pages.push([]); page = data.pages.length - 1; layout(); save(); }
    if (t === 'clear') {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.classList.add('warn'); setTimeout(() => { delete b.dataset.sure; b.classList.remove('warn'); }, 2500); return; }
      undo.push({ type: 'clear', page, all: strokes() }); data.pages[page] = []; redraw(); save();
    }
    ui();
  });

  const pt = e => {
    const r = fg.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) / scale * 10) / 10, Math.round((e.clientY - r.top) / scale * 10) / 10,
      Math.round((e.pointerType === 'pen' ? (e.pressure || .5) : .5) * 100) / 100];
  };
  function eraseAt(x, y, rec) {
    const s = strokes(), R = 16;
    for (let i = s.length - 1; i >= 0; i--) {
      const p = s[i].p;
      for (let j = 0; j < p.length; j += 3) if (Math.abs(p[j] - x) < R && Math.abs(p[j + 1] - y) < R) { rec.push({ i, s: s[i] }); s.splice(i, 1); break; }
    }
  }
  fg.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen' && !penSeen) { penSeen = true; ui(); }
    if (e.pointerType === 'touch' && !fingerDraws()) return;
    if (e.button > 0) return;
    e.preventDefault(); fg.setPointerCapture(e.pointerId);
    const [x, y, pr] = pt(e);
    if (tool === 'er') { cur = { er: [] }; eraseAt(x, y, cur.er); redraw(); return; }
    cur = tool === 'hl' ? { h: 1, w: 26, p: [x, y, pr] } : { c: color, w: thick ? 7 : 3.6, p: [x, y, pr] };
  });
  fg.addEventListener('pointermove', e => {
    if (!cur) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      const [x, y, pr] = pt(ev);
      if (cur.er) { const n = cur.er.length; eraseAt(x, y, cur.er); if (cur.er.length !== n) redraw(); continue; }
      const p = cur.p, lx = p[p.length - 3], ly = p[p.length - 2];
      if (Math.abs(x - lx) + Math.abs(y - ly) < 1.2) continue;
      p.push(x, y, pr);
      if (!cur.h) drawStroke(fctx, { c: cur.c, w: cur.w, p: p.slice(-6) }, scale);
    }
    if (cur.h) { redraw(); drawStroke(fctx, cur, scale); }
  });
  const end = () => {
    if (!cur) return;
    if (cur.er) { if (cur.er.length) { undo.push({ type: 'erase', page, items: cur.er }); save(); } }
    else { strokes().push(cur); undo.push({ type: 'add', page }); if (cur.p.length === 3) redraw(); save(); }
    cur = null;
  };
  fg.addEventListener('pointerup', end); fg.addEventListener('pointercancel', end);
  fg.addEventListener('touchstart', e => { if (fingerDraws() || [...e.touches].some(t => t.touchType === 'stylus')) e.preventDefault(); }, { passive: false });

  const onKey = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); bar.querySelector('[data-t=undo]').click(); } };
  addEventListener('keydown', onKey);
  const ro = new ResizeObserver(() => layout()); ro.observe(host);
  addEventListener('resize', layout);
  layout(); ui();

  return {
    busy: () => !!cur,
    setData(d) { if (cur) return; data = d && Array.isArray(d.pages) ? structuredClone(d) : { pages: [[]] }; page = Math.min(page, data.pages.length - 1); layout(); ui(); },
    flush() { if (saveT) { clearTimeout(saveT); onSave(structuredClone(data)); saveT = null; } },
    destroy() { this.flush(); ro.disconnect(); removeEventListener('resize', layout); removeEventListener('keydown', onKey); host.innerHTML = ''; },
    relayout: layout,
  };
}
