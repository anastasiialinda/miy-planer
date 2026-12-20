// Сховище: IndexedDB на пристрої + синхронізація з Supabase.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const SB_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
let idb = null;
export const mem = new Map();          // усе, крім рукописних сторінок
const storeOf = k => (k.startsWith('ink:') ? 'ink' : 'kv');

function req(r) {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
// Safari на iPhone іноді закриває базу, коли програма у фоні — тоді відкриваємо її знову
async function st(name, mode = 'readonly') {
  if (!idb) idb = await openDb();
  try { return idb.transaction(name, mode).objectStore(name); }
  catch (e) { try { idb.close(); } catch (x) {} idb = await openDb(); return idb.transaction(name, mode).objectStore(name); }
}

function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('miy-planer', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('kv', { keyPath: 'key' });
      d.createObjectStore('ink', { keyPath: 'key' });
    };
    r.onsuccess = () => { const d = r.result; d.onclose = () => { if (idb === d) idb = null; }; d.onversionchange = () => { d.close(); if (idb === d) idb = null; }; res(d); };
    r.onerror = () => rej(r.error);
  });
}

export async function init() {
  idb = await openDb();
  const all = await req((await st('kv')).getAll());
  for (const r of all) if (!r.deleted) mem.set(r.key, r.data);
  try { await navigator.storage?.persist?.(); } catch (e) {}
}

export const get = k => mem.get(k);
export const list = prefix => [...mem.entries()].filter(([k]) => k.startsWith(prefix));

export async function getInk(k) {
  const r = await req((await st('ink')).get(k));
  return r && !r.deleted ? r.data : null;
}

// data = null означає «видалити»
export async function put(k, data) {
  const rec = { key: k, data, updated: Date.now(), dirty: 1, deleted: data == null };
  if (storeOf(k) === 'kv') { if (data == null) mem.delete(k); else mem.set(k, data); }
  await req((await st(storeOf(k), 'readwrite')).put(rec));
  schedulePush();
}

export async function exportAll() {
  const kv = await req((await st('kv')).getAll());
  const ink = await req((await st('ink')).getAll());
  return { app: 'miy-planer', at: new Date().toISOString(), kv, ink };
}

/* ---------------- синхронізація ---------------- */
let sb = null, user = null, syncing = false, pushT = null;
const subs = new Set();
export const status = { state: SUPABASE_URL ? 'signed-out' : 'off', msg: '', last: null, email: '' };
export const onChange = f => subs.add(f);
const emit = keys => subs.forEach(f => f(keys || []));

export async function initSync() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) { status.state = 'off'; emit(); return; }
  try {
    const { createClient } = await import(SB_LIB);
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  } catch (e) {
    status.state = 'offline'; status.msg = 'Немає інтернету — синхронізуюсь пізніше'; emit();
    addEventListener('online', () => initSync(), { once: true });
    return;
  }
  const { data } = await sb.auth.getSession();
  setUser(data.session?.user || null);
  sb.auth.onAuthStateChange((_e, s) => { const was = user?.id; setUser(s?.user || null); if (user && user.id !== was) syncNow(); });
  addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  setInterval(syncNow, 60000);
  if (user) syncNow();
}
function setUser(u) {
  user = u; status.email = u?.email || '';
  status.state = u ? 'ok' : 'signed-out';
  emit();
}

export async function signUp(email, password) {
  if (!sb) throw new Error('Синхронізацію ще не налаштовано (config.js)');
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split('#')[0] } });
  if (error) throw error;
  return data.session ? 'in' : 'confirm';
}
export async function signIn(email, password) {
  if (!sb) throw new Error('Синхронізацію ще не налаштовано (config.js)');
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function signOut() { if (sb) await sb.auth.signOut(); }

function schedulePush() { clearTimeout(pushT); pushT = setTimeout(syncNow, 1500); }

async function dirty(name) { return (await req((await st(name)).getAll())).filter(r => r.dirty); }
async function clearDirty(name, k, updated) {
  const s = await st(name, 'readwrite');
  return new Promise(res => {
    const g = s.get(k);
    g.onsuccess = () => { const c = g.result; if (c && c.updated === updated) { c.dirty = 0; s.put(c); } };
    s.transaction.oncomplete = res; s.transaction.onerror = res;
  });
}

async function push() {
  const recs = [...await dirty('kv'), ...await dirty('ink')];
  for (let i = 0; i < recs.length; i += 40) {
    const b = recs.slice(i, i + 40);
    const rows = b.map(r => ({ user_id: user.id, key: r.key, data: r.deleted ? null : r.data, deleted: !!r.deleted, client_ts: r.updated }));
    const { error } = await sb.from('entries').upsert(rows, { onConflict: 'user_id,key' });
    if (error) throw error;
    for (const r of b) await clearDirty(storeOf(r.key), r.key, r.updated);
  }
}

async function pull() {
  const ck = 'cursor:' + user.id;
  let cur = localStorage.getItem(ck) || '1970-01-01T00:00:00Z';
  const changed = [];
  for (;;) {
    const { data, error } = await sb.from('entries').select('key,data,deleted,client_ts,updated_at')
      .gt('updated_at', cur).order('updated_at').limit(300);
    if (error) throw error;
    for (const r of data) {
      const name = storeOf(r.key);
      const loc = await req((await st(name)).get(r.key));
      if (!loc || !loc.dirty || r.client_ts >= loc.updated) {
        await req((await st(name, 'readwrite')).put({ key: r.key, data: r.data, updated: Number(r.client_ts), dirty: 0, deleted: r.deleted }));
        if (name === 'kv') { if (r.deleted) mem.delete(r.key); else mem.set(r.key, r.data); }
        changed.push(r.key);
      }
      cur = r.updated_at;
    }
    if (data.length < 300) break;
  }
  localStorage.setItem(ck, cur);
  if (changed.length) emit(changed);
}

export async function syncNow() {
  if (!sb || !user || syncing || !navigator.onLine) return;
  syncing = true; status.state = 'sync'; emit();
  try {
    await push(); await pull();
    status.state = 'ok'; status.msg = ''; status.last = new Date();
  } catch (e) {
    status.state = 'error'; status.msg = e.message || String(e);
  } finally { syncing = false; emit(); }
}
