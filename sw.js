/* Webby 서비스 워커: 온라인 우선(network-first).
   같은 사이트의 파일만 다룬다. supabase.co(로그인·DB·함수·실시간)와 다른 사이트 요청은 가로채지 않는다. */
var CACHE='wsm-v156';
self.addEventListener('install',function(e){ self.skipWaiting(); });
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(ks){ return Promise.all(ks.filter(function(k){ return k!==CACHE; }).map(function(k){ return caches.delete(k); })); }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener('fetch',function(e){
  var req=e.request, url;
  try{ url=new URL(req.url); }catch(_){ return; }
  if(req.method!=='GET') return;
  if(/(^|\.)supabase\.co$/i.test(url.hostname)) return;
  if(url.origin!==self.location.origin) return;
  if(req.headers.get('upgrade')==='websocket') return;
  e.respondWith(
    fetch(req,{cache:'no-store'}).then(function(res){
      if(res&&res.ok&&res.type==='basic'){ var cp=res.clone(); caches.open(CACHE).then(function(c){ c.put(req,cp); }); }
      return res;
    }).catch(function(){
      return caches.match(req,{ignoreSearch:true}).then(function(m){
        if(m||req.mode!=='navigate') return m;
        return caches.match('./').then(function(x){ return x||caches.match('index.html'); });
      }).then(function(m){ return m||Response.error(); });
    })
  );
});
self.addEventListener('message',function(e){ if(e.data==='wsm-clear'){ caches.keys().then(function(ks){ return Promise.all(ks.map(function(k){ return caches.delete(k); })); }); } });
