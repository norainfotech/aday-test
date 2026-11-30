const $ = (i) => document.getElementById(i);
const send = (m) => new Promise((r) => chrome.runtime.sendMessage(m, r));
const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tm = (s) => (s ? new Date(s).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
let paused = false;

async function load() {
  const s = await send({ t: 'status' });
  if (!s || !s.email || s.error === 'Eklentide giriş yok' || s.error === 'not_authenticated') { $('login').classList.remove('hide'); $('main').classList.add('hide'); return; }
  $('login').classList.add('hide'); $('main').classList.remove('hide');
  paused = !!s.paused;
  $('who').innerHTML = 'Bağlı: <b>' + esc(s.email) + '</b> <span class="muted">· Sürüm ' + esc(s.ver) + '</span>';
  $('stat').innerHTML = s.error ? '<span class="err">Sunucuya ulaşılamadı: ' + esc(s.error) + '</span>'
    : 'Bugün gönderilen: <b>' + s.today + '/' + s.max + '</b> · Son kontrol: ' + tm(s.checked) + (paused ? ' · <span class="err">Duraklatıldı</span>' : ' · <span class="ok">Çalışıyor</span>');
  $('b_pause').textContent = paused ? 'Devam et' : 'Duraklat';
  $('log').innerHTML = (s.log || []).map((l) => '<div>' + esc(l) + '</div>').join('') || '<span class="muted">Henüz işlem yok.</span>';
}
function busy(b, on) { ['b_send', 'b_chk', 'b_pause', 'b_out'].forEach((i) => ($(i).disabled = on)); if (on) $('msg').textContent = b; }

$('b_otp').onclick = async () => { const r = await send({ t: 'otp', email: $('em').value.trim().toLowerCase() }); if (r && r.ok) { $('lm').textContent = 'Giriş linki e-postana gönderildi. Bu pencere kapanabilir; linke tıkladıktan sonra eklentiyi yeniden açıp adresi 2. kutuya yapıştır.'; } else $('lm').textContent = 'Kod gönderilemedi.'; };
$('b_lnk').onclick = async () => { const r = await send({ t: 'link', url: $('lnk').value.trim() }); $('lnk').value = ''; if (r && r.ok) load(); else $('lm').textContent = r && r.error ? r.error : 'Giriş yapılamadı. Linkin süresi dolmuş olabilir, yeniden kod gönder.'; };
$('b_send').onclick = async () => { busy('Gönderiliyor…', true); const r = await send({ t: 'send' }); busy('', false); $('msg').textContent = r && r.ok ? (r.msg === 'busy' ? 'Başka bir işlem sürüyor.' : r.msg) : 'Hata: ' + (r && r.error); load(); };
$('b_chk').onclick = async () => { busy('Kontrol ediliyor… (birkaç dakika sürebilir)', true); const r = await send({ t: 'check' }); busy('', false); $('msg').textContent = r && r.ok ? (r.msg === 'busy' ? 'Başka bir işlem sürüyor.' : r.msg) : 'Hata: ' + (r && r.error); load(); };
$('b_pause').onclick = async () => { await send({ t: 'pause', v: !paused }); load(); };
$('b_out').onclick = async () => { await send({ t: 'logout' }); load(); };
load();
