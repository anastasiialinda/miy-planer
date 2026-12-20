// Розклад дня: події з часом, як у календарі.
export const CATS = {
  online:   { n: 'Онлайн-заняття', c: '#3b7db6' },
  school:   { n: 'Школа (офлайн)', c: '#66763a' },
  personal: { n: 'Особисте',       c: '#7d2337' },
  event:    { n: 'Подія',          c: '#d9a640' },
};
export const REPEAT = { '': 'Не повторювати', daily: 'Щодня', weekdays: 'По буднях', weekly: 'Щотижня' };
export const REMIND = { '': 'Без нагадування', 0: 'У момент початку', 10: 'За 10 хв', 30: 'За 30 хв', 60: 'За 1 год', 1440: 'За 1 день' };

const H0 = 6, H1 = 24, PX = 0.9; // години на шкалі і пікселів на хвилину
export const toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
export const fromMin = m => { m = Math.max(0, Math.min(24 * 60 - 1, Math.round(m))); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function occurs(e, k) {
  if (!e?.date) return false;
  if ((e.skip || []).includes(k)) return false;
  if (e.date === k) return true;
  if (!e.repeat || k < e.date || (e.until && k > e.until)) return false;
  const d = parse(k).getDay();
  if (e.repeat === 'daily') return true;
  if (e.repeat === 'weekdays') return d > 0 && d < 6;
  if (e.repeat === 'weekly') return d === parse(e.date).getDay();
  return false;
}
export function eventsOn(list, k) {
  return list.filter(([, e]) => occurs(e, k)).map(([id, e]) => ({ ...e, id: String(id).replace(/^ev:/, '') })).sort((a, b) => toMin(a.start) - toMin(b.start));
}

// розставляє події, що перетинаються, у колонки
function columns(evs) {
  const out = []; let group = [], gEnd = -1;
  const flush = () => { const cols = []; for (const e of group) { let c = cols.findIndex(end => end <= toMin(e.start)); if (c < 0) { c = cols.length; cols.push(0); } cols[c] = toMin(e.end); e._c = c; } group.forEach(e => { e._n = cols.length; out.push(e); }); group = []; };
  for (const e of evs) { if (toMin(e.start) >= gEnd && group.length) flush(); group.push(e); gEnd = Math.max(gEnd, toMin(e.end)); }
  if (group.length) flush();
  return out;
}

export function timelineHTML(evs, k, isToday) {
  let hours = '';
  for (let h = H0; h < H1; h++) hours += `<div class="tl-h" style="top:${(h - H0) * 60 * PX}px"><span>${String(h).padStart(2, '0')}:00</span></div>`;
  const now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
  const items = columns(evs.filter(e => toMin(e.end) > H0 * 60)).map(e => {
    const top = (Math.max(toMin(e.start), H0 * 60) - H0 * 60) * PX, h = Math.max((toMin(e.end) - Math.max(toMin(e.start), H0 * 60)) * PX, 22);
    const c = CATS[e.cat] || CATS.personal;
    return `<div class="ev" data-ev="${esc(e.id)}" style="top:${top}px;height:${h}px;left:calc(54px + (100% - 58px) * ${e._c} / ${e._n});width:calc((100% - 58px) / ${e._n} - 3px);--ec:${c.c}">
      <b>${esc(e.title || 'Без назви')}</b><span class="et">${e.start}–${e.end}${e.repeat ? ' · ↻' : ''}</span><i class="rs" aria-hidden="true"></i></div>`;
  }).join('');
  return `<div class="tl-box"><div class="tl" data-day="${k}" style="height:${(H1 - H0) * 60 * PX}px">${hours}${isToday && nm >= H0 * 60 ? `<div class="tl-now" style="top:${(nm - H0 * 60) * PX}px"></div>` : ''}${items}</div></div>`;
}

// перетягування і зміна тривалості; tap — відкрити подію; натискання на порожнє місце — нова подія
export function bindTimeline(root, { onMove, onOpen, onNew, setBusy }) {
  const tl = root.querySelector('.tl'); if (!tl) return;
  let drag = null;
  tl.addEventListener('pointerdown', e => {
    const ev = e.target.closest('.ev'); if (!ev) return;
    e.preventDefault(); ev.setPointerCapture(e.pointerId);
    const resize = !!e.target.closest('.rs');
    drag = { ev, id: ev.dataset.ev, y: e.clientY, top: parseFloat(ev.style.top), h: parseFloat(ev.style.height), resize, moved: false };
    setBusy(true);
  });
  tl.addEventListener('pointermove', e => {
    if (!drag) return;
    const dy = e.clientY - drag.y; if (Math.abs(dy) > 6) drag.moved = true; if (!drag.moved) return;
    const snap = v => Math.round(v / (15 * PX)) * 15 * PX;
    if (drag.resize) drag.ev.style.height = Math.max(15 * PX, snap(drag.h + dy)) + 'px';
    else drag.ev.style.top = Math.max(0, snap(drag.top + dy)) + 'px';
    const s = H0 * 60 + parseFloat(drag.ev.style.top) / PX, en = s + parseFloat(drag.ev.style.height) / PX;
    drag.ev.querySelector('.et').textContent = fromMin(s) + '–' + fromMin(en);
  });
  const up = () => {
    if (!drag) return;
    const d = drag; drag = null; setBusy(false);
    if (!d.moved) { onOpen(d.id); return; }
    const s = H0 * 60 + parseFloat(d.ev.style.top) / PX, en = s + parseFloat(d.ev.style.height) / PX;
    onMove(d.id, fromMin(s), fromMin(en));
  };
  tl.addEventListener('pointerup', up); tl.addEventListener('pointercancel', up);
  tl.addEventListener('click', e => {
    if (e.target.closest('.ev')) return;
    const r = tl.getBoundingClientRect(), m = H0 * 60 + (e.clientY - r.top) / PX;
    onNew(fromMin(Math.floor(m / 30) * 30));
  });
}

// файл .ics для Календаря iPhone / iPad / Mac
const icsEsc = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
export function icsEvent(e) {
  const d = e.date.replace(/-/g, ''), t = x => x.replace(':', '') + '00';
  const rr = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY' }[e.repeat];
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Miy Planer//UK', 'BEGIN:VEVENT', `UID:${e.id}@miy-planer`, `DTSTAMP:${stamp()}`,
    `DTSTART:${d}T${t(e.start)}`, `DTEND:${d}T${t(e.end)}`, `SUMMARY:${icsEsc(e.title)}`, `CATEGORIES:${icsEsc((CATS[e.cat] || CATS.personal).n)}`];
  if (e.note) lines.push(`DESCRIPTION:${icsEsc(e.note)}`);
  if (rr) lines.push(`RRULE:${rr}${e.until ? ';UNTIL=' + e.until.replace(/-/g, '') + 'T235959' : ''}`);
  if (e.remind !== '' && e.remind != null) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(e.title)}`, `TRIGGER:-PT${+e.remind}M`, 'END:VALARM');
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}
export function icsAllDay(id, k, title, alarmDays) {
  const d = k.replace(/-/g, ''), n = new Date(parse(k).getTime() + 864e5), d2 = n.getFullYear() + String(n.getMonth() + 1).padStart(2, '0') + String(n.getDate()).padStart(2, '0');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Miy Planer//UK', 'BEGIN:VEVENT', `UID:${id}@miy-planer`, `DTSTAMP:${stamp()}`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${d2}`, `SUMMARY:${icsEsc(title)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(title)}`, `TRIGGER:-P${alarmDays}D`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
export function openIcs(text, name) {
  const iOS = /iPad|iPhone/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  if (iOS) { location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(text); return; }
  const u = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  const a = document.createElement('a'); a.href = u; a.download = name + '.ics'; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 5000);
}
