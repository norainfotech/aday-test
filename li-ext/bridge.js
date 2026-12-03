// Panel ile eklenti arasında köprü: Güncelle butonu LinkedIn kontrolünü buradan başlatır; panel eklentiye oturumu da buradan açtırır.
const post = (o) => window.postMessage(Object.assign({ src: 'nora-ext' }, o), location.origin);
chrome.runtime.sendMessage({ t: 'authed' }, (r) => post({ t: 'hello', ver: chrome.runtime.getManifest().version, authed: !!(r && r.authed) }));
window.addEventListener('message', (e) => {
  const d = e.data || {};
  if (e.source !== window || d.src !== 'nora-panel') return;
  if (d.t === 'check') chrome.runtime.sendMessage({ t: 'quick' }, (r) => {
    const err = chrome.runtime.lastError ? 'Eklentiye ulaşılamadı' : (r && !r.ok ? (r.error || 'Hata') : null);
    post({ t: 'done', msg: r && r.msg, err });
  });
  // panelde onaylanan LinkedIn mesajı hemen gönderilir (sırayı beklemez)
  if (d.t === 'send') chrome.runtime.sendMessage({ t: 'send' }, (r) => post({ t: 'sent', msg: r && r.msg, err: chrome.runtime.lastError ? 'Eklentiye ulaşılamadı' : (r && !r.ok ? (r.error || 'Hata') : null) }));
  if (d.t === 'pair' && d.token_hash) chrome.runtime.sendMessage({ t: 'pair', token_hash: d.token_hash }, (r) => post({ t: 'paired', ok: !!(r && r.ok), err: r && r.error }));
});
