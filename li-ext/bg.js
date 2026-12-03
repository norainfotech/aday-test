// Nora LinkedIn eklentisi: panelde onaylanan LinkedIn işlerini gönderir, günde bir kez kabul ve cevapları kontrol eder.
const VER = '1.1.1';
const SB = 'https://fulwkbmmsobyecelmqdj.supabase.co';
const KEY = 'sb_publishable_a13BN32K4vLsLhluf2o19w_5hTf50_m';
const HOURS = [8, 23];          // sıradaki (toplu) mesajlar yalnız bu saatler arasında gider; onaylanan tek mesaj hemen gider
const GAP = [90, 240];          // iki gönderim arası rastgele bekleme (sn)
const CHECK = [11, 2];          // kontrol saatleri: 11:00'dan 02:00'ye kadar saat başı
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const st = (k) => chrome.storage.local.get(k).then((o) => (typeof k === 'string' ? o[k] : o));
const put = (o) => chrome.storage.local.set(o);
async function log(msg) { const l = (await st('log')) || []; l.unshift(new Date().toLocaleString('tr-TR') + ' · ' + msg); await put({ log: l.slice(0, 30) }); }

// ---------- oturum ----------
async function session() {
  let s = await st('sess');
  if (!s) return null;
  if (s.expires_at - Date.now() / 1000 < 120) {
    const r = await fetch(SB + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }) });
    const j = await r.json().catch(() => ({}));
    if (!j.access_token) { if (r.status === 400 || r.status === 401) await put({ sess: null }); return null; }
    s = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: s.email };
    await put({ sess: s });
  }
  return s;
}
async function api(body) {
  const s = await session();
  if (!s) throw new Error('Eklentide giriş yok');
  const r = await fetch(SB + '/functions/v1/li-ext', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify(Object.assign({ ver: VER }, body)) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}

// ---------- sekme ----------
async function openTab(url) { const t = await chrome.tabs.create({ url, active: false }); await waitLoad(t.id); return t.id; }
async function go(tabId, url) { await chrome.tabs.update(tabId, { url }); await waitLoad(tabId); }
function waitLoad(tabId) {
  return new Promise((res) => {
    let done = false; const fin = () => { if (!done) { done = true; chrome.tabs.onUpdated.removeListener(fn); res(); } };
    const fn = (id, info) => { if (id === tabId && info.status === 'complete') setTimeout(fin, 1500); };
    chrome.tabs.onUpdated.addListener(fn); setTimeout(fin, 30000);
  });
}
async function run(tabId, func, args) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args: args || [] });
  return r ? r.result : null;
}
async function closeTab(tabId) { try { await chrome.tabs.remove(tabId); } catch (e) { /* zaten kapalı */ } }

// ---------- sayfada çalışan kod (her biri kendi içinde bağımsız) ----------
// Profil başlığı: isim, derece, butonlar
function pgProfile(expected) {
  const norm = (s) => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const T = (e) => (e.innerText || '').trim();
  return (async () => {
    let top = null;
    for (let i = 0; i < 40; i++) { top = document.querySelector('main section'); if (top && top.querySelector('h1,h2')) break; await new Promise((r) => setTimeout(r, 500)); }
    if (!top) return { err: 'Profil sayfası açılmadı' + (/login|checkpoint|authwall/.test(location.href) ? ' (LinkedIn oturumu yok)' : '') };
    const h = top.querySelector('h1,h2'), name = T(h);
    // yalnız profil başlığı: isimden yukarı, butonların bulunduğu kutuya kadar
    const isAct = (e) => /^(Mesaj gönder|Mesaj|Message|Bağlantı kur|Connect|Beklemede|Pending|Takip et|Follow)$/.test(T(e));
    let box = h; while (box && box !== top && ![...box.querySelectorAll('a,button')].some(isAct)) box = box.parentElement;
    box = box || top;
    const els = [...box.querySelectorAll('a,button')];
    const byTxt = (re) => els.find((e) => re.test(T(e)));
    const exp = norm(expected).split(' ').filter(Boolean), got = norm(name);
    const nameOk = exp.length ? (got.includes(exp[0]) && got.includes(exp[exp.length - 1])) : false;
    const head = box.innerText || '';
    const msg = byTxt(/^(Mesaj gönder|Mesaj|Message)$/);
    return {
      name, nameOk,
      degree1: /·\s*1\.|·\s*1st\b/.test(head),
      pending: !!byTxt(/^(Beklemede|Pending)$/),
      connect: !!byTxt(/^(Bağlantı kur|Connect)$/),
      msgHref: msg && msg.tagName === 'A' ? msg.href : null,
    };
  })();
}

// Bağlantı daveti (not varsa ekler). Gönder butonuna basmadan önce notu doğrular.
function pgInvite(note) {
  const T = (e) => (e.innerText || '').trim();
  const deep = (pred) => { const r = []; const w = (n) => { if (n.nodeType === 1 && pred(n)) r.push(n); if (n.shadowRoot) w(n.shadowRoot); for (const c of n.children || []) w(c); }; w(document.documentElement); return r; };
  const wait = async (fn, ms) => { for (let i = 0; i < ms / 300; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return null; };
  const btn = (re) => deep((n) => n.tagName === 'BUTTON' && (re.test(T(n)) || re.test(n.getAttribute('aria-label') || '')) && !n.disabled)[0];
  return (async () => {
    const top = document.querySelector('main section');
    let c = top && [...top.querySelectorAll('a,button')].find((e) => /^(Bağlantı kur|Connect)$/.test(T(e)));
    if (!c) {
      const more = top && [...top.querySelectorAll('button')].find((e) => /^(Daha fazla|More)$/.test(e.getAttribute('aria-label') || T(e)));
      if (more) { more.click(); c = await wait(() => deep((n) => /^(Bağlantı kur|Connect)$/.test(T(n)) && n.offsetParent !== null)[0], 3000); }
    }
    if (!c) return { err: 'Bağlantı kur butonu bulunamadı' };
    c.click();
    const add = await wait(() => btn(/^(Not ekle|Add a note)$/), 8000);
    const without = btn(/^(Not olmadan gönderin|Not olmadan gönder|Send without a note)$/);
    if (!add && !without) return { err: 'Davet penceresi açılmadı' };
    if (note) {
      if (!add) return { err: 'Not ekleme seçeneği yok' };
      add.click();
      const ta = await wait(() => deep((n) => n.tagName === 'TEXTAREA' && (n.id === 'custom-message' || n.name === 'message'))[0], 5000);
      if (!ta) return { err: 'Not alanı bulunamadı' };
      const max = +(ta.getAttribute('maxlength') || 300);
      if (note.length > max) return { err: 'Not ' + max + ' karakteri aşıyor (' + note.length + ')' };
      ta.focus();
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, note);
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 600));
      if (ta.value !== note) return { err: 'Not alana doğru yazılamadı' };
      const send = await wait(() => btn(/^(Davetiye gönder|Send invitation|Gönder|Send)$/), 4000);
      if (!send) return { err: 'Gönder butonu aktif olmadı' };
      send.click();
    } else {
      if (!without) return { err: 'Notsuz gönder seçeneği yok' };
      without.click();
    }
    await new Promise((r) => setTimeout(r, 2500));
    return { clicked: true };
  })();
}

// Mesaj (bağlantıya ya da InMail). Metni yazar, alandaki metni doğrular, sonra gönderir ve konuşmada görünmesini bekler.
function pgMessage(text, subject) {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const wait = async (fn, ms) => { for (let i = 0; i < ms / 300; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return null; };
  return (async () => {
    const ed = await wait(() => document.querySelector('.msg-form__contenteditable'), 15000);
    if (!ed) {
      const t = document.body.innerText || '';
      if (/Henüz yanıt almadınız|haven.t received a response/i.test(t)) return { err: 'Önceki InMail cevaplanmadan yeni mesaj gönderilemiyor' };
      return { err: 'Mesaj alanı bulunamadı' };
    }
    const form = ed.closest('form') || document;
    const subj = form.querySelector('input[name="subject"], .msg-form__subject, input[placeholder*="Konu"], input[placeholder*="Subject"]');
    if (subj) {
      if (!subject) return { err: 'InMail için konu gerekli' };
      subj.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(subj, subject);
      subj.dispatchEvent(new Event('input', { bubbles: true }));
    }
    ed.focus();
    document.execCommand('selectAll', false, null); document.execCommand('delete', false, null);
    document.execCommand('insertText', false, text);
    await new Promise((r) => setTimeout(r, 700));
    if (norm(ed.innerText) !== norm(text)) {
      // ikinci yol: yapıştırma
      document.execCommand('selectAll', false, null); document.execCommand('delete', false, null);
      const dt = new DataTransfer(); dt.setData('text/plain', text);
      ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 700));
      if (norm(ed.innerText) !== norm(text)) { document.execCommand('selectAll', false, null); document.execCommand('delete', false, null); return { err: 'Metin alana doğru yazılamadı, gönderilmedi' }; }
    }
    const send = await wait(() => { const b = form.querySelector('.msg-form__send-button, button[type="submit"]'); return b && !b.disabled ? b : null; }, 5000);
    if (!send) return { err: 'Gönder butonu aktif olmadı' };
    send.click();
    const key = norm(text).slice(0, 60);
    const ok = await wait(() => [...document.querySelectorAll('.msg-s-event-listitem')].some((e) => !e.classList.contains('msg-s-event-listitem--other') && norm(e.innerText).includes(key)), 12000);
    return ok ? { sent: true, inmail: !!subj } : { err: 'Gönderildi mi doğrulanamadı, LinkedIn\'de kontrol et' };
  })();
}

// Mesaj kutusu: izlenen kişilerden gelen yeni cevaplar
function pgInbox(people) {
  const norm = (s) => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const wait = async (fn, ms) => { for (let i = 0; i < ms / 300; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return null; };
  return (async () => {
    await wait(() => document.querySelector('.msg-conversation-listitem'), 15000);
    const items = [...document.querySelectorAll('.msg-conversation-listitem')].slice(0, 30);
    const out = [];
    for (const it of items) {
      const nm = (it.querySelector('[class*=participant-names]') || {}).innerText || '';
      const sn = ((it.querySelector('.msg-conversation-card__message-snippet') || {}).innerText || '').trim();
      if (/^(Siz|You):/.test(sn)) continue;           // son mesaj bizden
      const p = people.find((x) => norm(x.name) && norm(x.name) === norm(nm));
      if (!p) continue;
      (it.querySelector('a, [tabindex="0"], .msg-conversation-listitem__link') || it).click();
      await new Promise((r) => setTimeout(r, 2500));
      const evs = [...document.querySelectorAll('.msg-s-event-listitem')];
      let lastMine = -1; evs.forEach((e, i) => { if (!e.classList.contains('msg-s-event-listitem--other')) lastMine = i; });
      const theirs = evs.slice(lastMine + 1).filter((e) => e.classList.contains('msg-s-event-listitem--other')).map((e) => ((e.querySelector('.msg-s-event-listitem__body') || e).innerText || '').trim()).filter(Boolean);
      if (theirs.length) out.push({ url: p.url, name: nm.trim(), text: theirs.join('\n').slice(0, 4000) });
    }
    return out;
  })();
}

// Kişi araması sonuç sayfası: profil linki, isim, unvan, konum, derece
function pgSearch() {
  return (async () => {
    for (let i = 0; i < 30; i++) { if (document.querySelector('main a[href*="/in/"]')) break; await new Promise((r) => setTimeout(r, 500)); }
    for (let y = 0; y < 6; y++) { window.scrollBy(0, 900); await new Promise((r) => setTimeout(r, 400)); }
    if (/login|checkpoint|authwall/.test(location.href)) return { err: 'LinkedIn oturumu yok' };
    const SKIP = /^(connect|message|follow|pending|bağlantı kur|bağlan|mesaj|takip et|beklemede|view .*profile|.*profilini görüntüle|status is (online|offline|reachable)|current:|past:|summary:|mevcut:|geçmiş:|özet:|\d+ (mutual|ortak).*|.*(mutual connection|ortak bağlantı).*|provides services.*|hizmet sunuyor.*)$/i;
    const out = new Map();
    for (const a of document.querySelectorAll('main a[href*="/in/"]')) {
      const m = a.href.match(/linkedin\.com\/in\/([^/?#]+)/); if (!m) continue;
      const url = 'https://www.linkedin.com/in/' + m[1] + '/';
      if (out.has(url)) continue;
      let box = a; for (let i = 0; i < 8 && box.parentElement; i++) { box = box.parentElement; if (box.tagName === 'LI' || (box.innerText || '').split('\n').filter((x) => x.trim()).length >= 4) break; }
      const span = a.querySelector('span[aria-hidden="true"]');
      const name = ((span && span.innerText) || a.innerText || '').split('\n')[0].replace(/\s+/g, ' ').trim();
      if (!name || name.length < 2) continue;
      const raw = (box.innerText || '').split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (!raw.slice(0, 3).includes(name)) continue; // kartın içindeki ortak bağlantı linkleri atlanır
      const dn = name.match(/\s*•\s*(1|2|3)(st|nd|rd|\.)?\+?\s*$/i);
      const lines = (box.innerText || '').split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x && x !== name && x !== '•' && !SKIP.test(x));
      let deg = 0; const di = lines.findIndex((x) => /^(•\s*)?(1st|2nd|3rd\+?|1\.|2\.|3\.\+?)(\s|$)|degree connection|derece bağlantı/i.test(x));
      if (di > -1) { const d = lines[di].match(/(1|2|3)/); deg = d ? +d[1] : 0; lines.splice(di, 1); }
      if (dn) deg = +dn[1];
      const rest = lines.filter((x) => !/^(1st|2nd|3rd|1\.|2\.|3\.)/i.test(x) && x.length > 1);
      out.set(url, { url, name: dn ? name.slice(0, dn.index).trim() : name, headline: rest[0] || '', loc: rest[1] || '', deg });
    }
    return { people: [...out.values()] };
  })();
}

// Bağlantılar sayfası (Yeni Eklenen sırasıyla): son kabul edilenlerin profil adresleri
// Şirket numarası: şirket sayfasındaki "çalışanlar" bağlantısından ya da kişinin deneyim sayfasındaki ilk (şu anki) şirketten
function pgCompany() {
  return (async () => {
    for (let i = 0; i < 30; i++) { if (document.querySelector('main a[href*="/company/"], a[href*="currentCompany"]')) break; await new Promise((r) => setTimeout(r, 500)); }
    if (/login|checkpoint|authwall/.test(location.href)) return { err: 'LinkedIn oturumu yok' };
    let cid = null;
    if (/\/company\//.test(location.pathname)) {
      for (const a of document.querySelectorAll('a[href*="currentCompany"]')) { const m = decodeURIComponent(a.href).match(/currentCompany=\["(\d+)"\]/); if (m && /COMPANY_PAGE_CANNED_SEARCH/.test(a.href)) { cid = m[1]; break; } }
    } else {
      for (const a of document.querySelectorAll('main a[href*="/company/"]')) { const m = a.href.match(/\/company\/(\d+)/); if (m) { cid = m[1]; break; } }
    }
    const main = document.querySelector('main') || document.body;
    return { cid, text: (document.title + ' | ' + (main.innerText || '').slice(0, 400)).replace(/\s+/g, ' ') };
  })();
}

function pgConnections() {
  return (async () => {
    for (let i = 0; i < 30; i++) { if (document.querySelector('main a[href*="/in/"]')) break; await new Promise((r) => setTimeout(r, 500)); }
    if (/login|checkpoint|authwall/.test(location.href)) return { err: 'LinkedIn oturumu yok' };
    let last = 0;
    for (let y = 0; y < 8; y++) {
      window.scrollTo(0, document.body.scrollHeight); await new Promise((r) => setTimeout(r, 1200));
      const more = [...document.querySelectorAll('main button')].find((b) => /daha fazla|show more|load more/i.test(b.innerText || ''));
      if (more) { more.click(); await new Promise((r) => setTimeout(r, 1500)); }
      const n = document.querySelectorAll('main a[href*="/in/"]').length; if (n === last && !more) break; last = n;
    }
    return { urls: [...new Set([...document.querySelectorAll('main a[href*="/in/"]')].map((a) => a.href.split('?')[0]))] };
  })();
}

// ---------- işler ----------
async function sendOne(item) {
  let tab = null;
  try {
    tab = await openTab(item.url);
    const p = await run(tab, pgProfile, [item.name]);
    if (!p || p.err) return { ok: false, err: (p && p.err) || 'Profil okunamadı' };
    if (!p.nameOk) return { ok: false, err: 'Profildeki isim uyuşmuyor: ' + p.name };
    const text = String(item.body || '').trim();
    // notsuz davet: zaten bağlantıysa ya da davet beklemedeyse iş yapılmış sayılır (kabul kontrolü sonra yakalar)
    if (!text && (p.degree1 || p.pending)) return { ok: true, mode: 'davet' };
    if (p.degree1 || (item.inmail && !p.connect && p.msgHref) || (item.inmail && p.pending && p.msgHref)) {
      if (!p.msgHref) return { ok: false, err: 'Mesaj butonu bulunamadı' };
      if (!text) return { ok: false, err: 'Mesaj metni boş' };
      await go(tab, p.msgHref);
      const r = await run(tab, pgMessage, [text, item.subject || '']);
      if (!r || r.err) return { ok: false, err: (r && r.err) || 'Mesaj gönderilemedi' };
      return { ok: true, mode: r.inmail ? 'inmail' : 'mesaj' };
    }
    if (p.pending) return { ok: false, err: 'Davet zaten beklemede; bağlantı olmadan mesaj için InMail seç' };
    if (text.length > 300) return { ok: false, err: 'Bağlantı değil; davet notu 300 karakteri aşıyor (' + text.length + ')' };
    const r = await run(tab, pgInvite, [text]);
    if (!r || r.err) return { ok: false, err: (r && r.err) || 'Davet gönderilemedi' };
    await go(tab, item.url);
    const q = await run(tab, pgProfile, [item.name]);
    if (q && q.pending) return { ok: true, mode: 'davet' };
    return { ok: false, err: 'Davet gönderildi mi doğrulanamadı, LinkedIn\'de kontrol et' };
  } catch (e) {
    return { ok: false, err: 'Eklenti hatası: ' + String(e.message || e).slice(0, 120) };
  } finally { if (tab) await closeTab(tab); }
}

async function searchRun(item) {
  // rol için kişi araması: istenen sayının ~3 katı profil toplanır, eleme ve davet sunucuda yapılır
  let tab = null; const people = []; let pages = 0;
  try {
    const want = (item.n || 10) * 3, max = Math.min(9, Math.ceil(want / 10) + 1);
    for (let p = item.page || 1; pages < max && people.length < want; p++) {
      const u = item.url + '&page=' + p;
      if (!tab) tab = await openTab(u); else await go(tab, u);
      const r = await run(tab, pgSearch, []);
      pages++;
      if (!r || r.err) { if (!people.length) return { ok: false, err: (r && r.err) || 'Arama sayfası okunamadı' }; break; }
      if (!r.people.length) break;
      people.push(...r.people);
      await sleep(rnd(4, 9) * 1000);
    }
  } catch (e) { if (!people.length) return { ok: false, err: 'Eklenti hatası: ' + String(e.message || e).slice(0, 120) }; }
  finally { if (tab) await closeTab(tab); }
  const r = await api({ action: 'found', id: item.id, people, pages });
  return { ok: true, msg: 'Arama: ' + people.length + ' profil, ' + (r.added || 0) + ' aday eklendi' };
}

async function lock(fn) {
  const l = await st('lock');
  if (l && Date.now() - l < 10 * 60e3) return 'busy';
  await put({ lock: Date.now() });
  try { return await fn(); } finally { await put({ lock: 0 }); }
}

async function sendNext(force) {
  const paused = await st('paused');
  const h = new Date().getHours();
  if (!force && (paused || h < HOURS[0] || h >= HOURS[1])) { await api({ action: 'status' }); return 'bekle'; }
  const next = (await st('nextAt')) || 0;
  if (!force && Date.now() < next) { await api({ action: 'status' }); return 'bekle'; }
  const q = await api({ action: 'queue' });
  if (!q.item) return q.reason === 'daily_limit' ? 'Günlük sınır doldu' : 'Sıra boş';
  const it = q.item;
  if (it.mode === 'sirket') {
    let tab = null, r = null;
    try { tab = await openTab(it.url); r = await run(tab, pgCompany, []); } catch (e) { r = { err: String(e.message || e).slice(0, 120) }; } finally { if (tab) await closeTab(tab); }
    if (!r || r.err) { await api({ action: 'result', id: it.id, ok: false, err: (r && r.err) || 'Şirket sayfası okunamadı' }); await log('Şirket sayfası hatası: ' + it.name); return 'Hata'; }
    const x = await api({ action: 'company', id: it.id, cid: r.cid, text: r.text });
    await log('Şirket sayfası: ' + it.name + (x && x.filter ? ' bulundu' : ' doğrulanamadı'));
    return 'Şirket sayfası';
  }
  if (it.mode === 'ara') {
    const x = await searchRun(it);
    if (!x.ok) await api({ action: 'result', id: it.id, ok: false, err: x.err });
    await log(x.ok ? x.msg : 'Arama hatası: ' + x.err);
    return x.ok ? x.msg : 'Hata: ' + x.err;
  }
  const r = await sendOne(it);
  await api({ action: 'result', id: it.id, ok: r.ok, mode: r.mode, err: r.err });
  await put({ nextAt: Date.now() + rnd(GAP[0], GAP[1]) * 1000 });
  await log((r.ok ? 'Gönderildi (' + r.mode + '): ' : 'Hata: ') + it.name + (r.ok ? '' : ' · ' + r.err));
  return r.ok ? 'Gönderildi: ' + it.name : 'Hata: ' + r.err;
}

async function check(full, quick) {
  const w = await api({ action: 'watch' });
  const people = w.people || [];
  const accepted = [];
  let tab = null, replies = [];
  try {
    // kabuller: tek tek profil açmak yerine Bağlantılar sayfasındaki son eklenenlere bakılır
    const pend = full ? people.filter((x) => x.pending) : [];
    if (pend.length) {
      tab = await openTab('https://www.linkedin.com/mynetwork/invite-connect/connections/');
      const r = await run(tab, pgConnections, []);
      const nk = (u) => { const m = String(u || '').match(/linkedin\.com\/in\/([^/?#]+)/i); try { return m ? decodeURIComponent(m[1]).toLowerCase() : ''; } catch (e) { return m ? m[1].toLowerCase() : ''; } };
      const got = new Set(((r && r.urls) || []).map(nk));
      for (const p of pend) if (got.has(nk(p.url))) accepted.push(p.url);
      await sleep((quick ? rnd(1, 2) : rnd(3, 6)) * 1000);
    }
    if (people.length) {
      if (tab) await go(tab, 'https://www.linkedin.com/messaging/'); else tab = await openTab('https://www.linkedin.com/messaging/');
      replies = (await run(tab, pgInbox, [people])) || [];
    }
  } finally { if (tab) await closeTab(tab); }
  const r = await api({ action: 'sync', accepted, replies });
  await put(full ? { checkedDay: new Date().toDateString(), inboxAt: Date.now() } : { inboxAt: Date.now() });
  const m = (full ? 'Kontrol: ' + r.accepted + ' kabul, ' : 'Mesaj kutusu: ') + r.replies + ' cevap';
  await log(m);
  return m;
}

async function tick() {
  if (!(await st('sess'))) return;
  try {
    await lock(async () => {
      // kontrol: 11:00–02:00 arası her saat başı (davet kabulleri ve mesaj kutusu)
      const d = new Date(), h = d.getHours(), key = d.toDateString() + ' ' + h;
      const inWin = h >= CHECK[0] || h <= CHECK[1];
      if (!(await st('paused')) && inWin && d.getMinutes() < 15 && (await st('checkedHour')) !== key) { await put({ checkedHour: key }); await check(true); }
      await sendNext(false);
    });
  } catch (e) { await log('Hata: ' + String(e.message || e).slice(0, 120)); }
}

chrome.runtime.onInstalled.addListener(() => chrome.alarms.create('tick', { periodInMinutes: 3 }));
chrome.runtime.onStartup.addListener(() => chrome.alarms.create('tick', { periodInMinutes: 3 }));
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'tick') tick(); });

// açılır pencereden gelen istekler
chrome.runtime.onMessage.addListener((m, _s, reply) => {
  (async () => {
    try {
      if (m.t === 'otp') {
        const r = await fetch(SB + '/auth/v1/otp', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: m.email, create_user: false }) });
        return reply({ ok: r.ok });
      }
      if (m.t === 'verify') {
        const r = await fetch(SB + '/auth/v1/verify', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'email', email: m.email, token: m.code }) });
        const j = await r.json().catch(() => ({}));
        if (!j.access_token) return reply({ ok: false });
        await put({ sess: { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: m.email } });
        chrome.alarms.create('tick', { periodInMinutes: 3 });
        const s = await api({ action: 'status' }).catch((e) => ({ error: e.message }));
        return reply({ ok: !s.error, error: s.error });
      }
      if (m.t === 'authed') return reply({ authed: !!(await session()) });
      if (m.t === 'pair') {
        // panelden gelen tek kullanımlık giriş koduyla eklentiye ayrı oturum açılır
        const r = await fetch(SB + '/auth/v1/verify', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'email', token_hash: m.token_hash }) });
        const j = await r.json().catch(() => ({}));
        if (!j.access_token) return reply({ ok: false, error: 'Bağlanamadı' });
        await put({ sess: { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: (j.user && j.user.email) || null } });
        chrome.alarms.create('tick', { periodInMinutes: 3 });
        await log('Panelden bağlandı');
        return reply({ ok: true });
      }
      if (m.t === 'link') {
        // e-postadaki giriş linkinin açtığı adresten oturumu alır (kod yerine link gelen hesaplar için)
        const h = String(m.url || '').split('#')[1] || '';
        const q = Object.fromEntries(new URLSearchParams(h));
        if (!q.access_token || !q.refresh_token) return reply({ ok: false, error: 'Adreste giriş bilgisi yok. Adres çubuğundaki adresin tamamını kopyala.' });
        let email = null; try { email = JSON.parse(atob(q.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email; } catch (e) { /* boş */ }
        await put({ sess: { access_token: q.access_token, refresh_token: q.refresh_token, expires_at: +q.expires_at || Math.floor(Date.now() / 1000) + (+q.expires_in || 3600), email } });
        chrome.alarms.create('tick', { periodInMinutes: 3 });
        const s = await api({ action: 'status' }).catch((e) => ({ error: e.message }));
        if (s.error) { await put({ sess: null }); return reply({ ok: false, error: 'Giriş başarısız: ' + s.error }); }
        return reply({ ok: true });
      }
      if (m.t === 'status') return reply(Object.assign({ ok: true, ver: VER, email: ((await st('sess')) || {}).email || null, paused: !!(await st('paused')), log: (await st('log')) || [] }, await api({ action: 'status' }).catch((e) => ({ error: e.message }))));
      if (m.t === 'send') { if (await st('paused')) return reply({ ok: true, msg: 'Eklenti duraklatılmış' }); const r = await lock(() => sendNext(true)); return reply({ ok: true, msg: r === 'busy' ? 'Eklenti şu an başka bir iş yapıyor; mesaj birkaç dakika içinde gider' : r }); }
      if (m.t === 'quick') { const r = await lock(() => check(true, true)); return reply({ ok: true, msg: r === 'busy' ? 'Eklenti şu an mesaj gönderiyor, biraz sonra tekrar dene' : r }); }
      if (m.t === 'check') return reply({ ok: true, msg: await lock(() => check(true)) });
      if (m.t === 'pause') { await put({ paused: !!m.v }); return reply({ ok: true }); }
      if (m.t === 'logout') { await put({ sess: null }); return reply({ ok: true }); }
      reply({ ok: false });
    } catch (e) { reply({ ok: false, error: String(e.message || e) }); }
  })();
  return true;
});
