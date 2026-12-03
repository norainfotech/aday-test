// Portal bildirimleri: aday portala kaydolunca, bilgi girince, CV yükleyince ya da başvuru formunu doldurunca sağ üstte görünür.
// Sayfa SB, KEY, sess, ensure() tanımlar; tıklanınca ne olacağını window.nbGo(e) belirler.
(function(){
var NBL=[],FL={full_name:'Ad',headline:'Başlık',country:'Ülke',city:'Şehir',phone:'Telefon',linkedin_url:'LinkedIn',years_experience:'Deneyim',skills:'Beceriler',experience:'İş deneyimi',education:'Eğitim',email:'E-posta',
 'prefs.langs':'Diller','prefs.emp_pref':'Çalışma türü','prefs.availability':'Müsaitlik','prefs.rate_day':'Ücret','prefs.reloc':'Taşınma','prefs.work_rights':'Çalışma izni','prefs.clearance':'Güvenlik yetkisi','prefs.mode':'Çalışma şekli'};
function e(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function ago(t){var m=Math.round((Date.now()-new Date(t).getTime())/60000);return m<1?'şimdi':m<60?m+' dk önce':m<1440?Math.round(m/60)+' sa önce':Math.round(m/1440)+' gün önce'}
function txt(x){var d=Array.isArray(x.detail)?x.detail:[];
 if(x.kind==='kayit')return 'Portala kaydoldu.';
 if(x.kind==='cv')return 'CV yükledi'+(d.length?' ('+d.join(', ')+')':'')+'.';
 if(x.kind==='basvuru')return 'Başvuru formunu doldurdu.';
 var L=[],q=0;d.forEach(function(k){if(/^soru\./.test(k))q++;else if(FL[k]&&L.indexOf(FL[k])<0)L.push(FL[k]);else if(/^prefs\./.test(k)&&L.indexOf('Tercihler')<0)L.push('Tercihler')});
 if(q)L.push(q>1?q+' soruya cevap':'Bir soruya cevap');
 return 'Bilgilerini güncelledi'+(L.length?': '+L.join(', '):'')+'.'}
function rpc(n,a){return ensure().then(function(){if(!sess)return null;return fetch(SB+'/rest/v1/rpc/'+n,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+sess.access_token},body:JSON.stringify(a||{})}).then(function(r){return r.ok?r.json():null})}).catch(function(){return null})}
function draw(){var b=document.getElementById('nbell');if(!b)return;b.classList.toggle('on',NBL.length>0);document.getElementById('nbn').textContent=NBL.length||'';
 var p=document.getElementById('nbp');if(!p)return;
 p.innerHTML='<div class="nbh"><b>Portal bildirimleri</b>'+(NBL.length?'<button type="button" class="nbs" data-nball="1">Tümü okundu</button>':'')+'</div>'
  +(NBL.length?NBL.map(function(x){return '<div class="nbi"><button type="button" class="nbg" data-nbgo="'+x.id+'" title="Detayına git"><b>'+e(x.name||'Aday')+'</b><span>'+e(txt(x))+'</span><i>'+ago(x.created_at)+'</i></button><button type="button" class="nbs" data-nbok="'+x.id+'" title="Okundu">Okundu</button></div>'}).join(''):'<div class="nbe">Yeni bildirim yok.</div>')}
function seen(ids){NBL=NBL.filter(function(x){return !ids||ids.indexOf(x.id)<0});draw();return rpc('portal_events_seen',{p_ids:ids})}
window.NB={load:function(){return rpc('portal_events_list').then(function(L){if(Array.isArray(L)){NBL=L;draw()}})}};
document.addEventListener('click',function(ev){var t=ev.target.closest&&ev.target.closest('#nbell,[data-nbgo],[data-nbok],[data-nball]'),p=document.getElementById('nbp');
 if(!t){if(p&&!p.classList.contains('hide')&&!ev.target.closest('#nbp'))p.classList.add('hide');return}
 ev.preventDefault();
 if(t.id==='nbell'){p.classList.toggle('hide');if(!p.classList.contains('hide'))NB.load();return}
 if(t.hasAttribute('data-nball')){seen(null);return}
 if(t.hasAttribute('data-nbok')){seen([+t.getAttribute('data-nbok')]);return}
 var x=NBL.filter(function(y){return String(y.id)===t.getAttribute('data-nbgo')})[0];if(!x)return;p.classList.add('hide');seen([x.id]);if(window.nbGo)window.nbGo(x)});
var st=document.createElement('style');st.textContent='#nbw{position:relative;display:inline-block;margin-right:8px}#nbell{position:relative}#nbell.on{color:#9a3412;background:#fff1e6}#nbn{margin-left:4px}#nbp{position:absolute;right:0;top:calc(100% + 6px);width:360px;max-height:70vh;overflow:auto;background:#fff;border:1px solid #e3e6ec;border-radius:12px;box-shadow:0 12px 32px rgba(16,24,40,.16);z-index:50;padding:6px;text-align:left}#nbp.hide{display:none}.nbh{display:flex;align-items:center;gap:8px;padding:8px 10px;font-size:14px}.nbh b{flex:1}.nbi{display:flex;align-items:center;gap:6px;border-top:1px solid #f0f2f5;padding:4px}.nbg{flex:1;min-width:0;display:block;text-align:left;background:none;border:0;padding:6px;border-radius:8px;color:#1c2330;cursor:pointer;font:inherit}.nbg:hover{background:#f6f7f9}.nbg b{display:block;font-size:13.5px}.nbg span{display:block;font-size:12.5px;color:#475467;margin-top:1px}.nbg i{display:block;font-style:normal;font-size:11.5px;color:#98a2b3;margin-top:2px}.nbs{padding:3px 10px;font-size:12px;border-radius:8px;background:#eef1f5;color:#344054;border:0;cursor:pointer;white-space:nowrap}.nbs:hover{background:#e3e7ee}.nbe{padding:14px 10px;color:#98a2b3;font-size:13px}';document.head.appendChild(st);
setInterval(function(){if(!document.hidden&&window.sess)NB.load()},120000);
})();
