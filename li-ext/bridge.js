// Panel ile eklenti arasında köprü: paneldeki Güncelle butonu LinkedIn kontrolünü buradan başlatır.
window.postMessage({ src: 'nora-ext', t: 'hello', ver: chrome.runtime.getManifest().version }, location.origin);
window.addEventListener('message', (e) => {
  const d = e.data || {};
  if (e.source !== window || d.src !== 'nora-panel' || d.t !== 'check') return;
  chrome.runtime.sendMessage({ t: 'quick' }, (r) => {
    const err = chrome.runtime.lastError ? 'Eklentiye ulaşılamadı' : (r && !r.ok ? (r.error || 'Hata') : null);
    window.postMessage({ src: 'nora-ext', t: 'done', msg: r && r.msg, err }, location.origin);
  });
});
