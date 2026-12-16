/* Webby 서비스 워커 v180: 빠른 응답(1.5초 타임아웃 캐시 폴백 + 백그라운드 최신본 갱신).
   같은 사이트의 GET 파일만 다룬다. supabase.co(로그인·DB·함수·실시간)와 다른 사이트 요청은 가로채지 않는다. */
var CACHE='wsm-v186';
var NET_TIMEOUT=1500;
self.addEventListener('install',function(e){ self.skipWaiting(); });
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(ks){ return Promise.all(ks.filter(function(k){ return k!==CACHE; }).map(function(k){ return caches.delete(k); })); }).then(function(){ return self.clients.claim(); }));
});
function putCache(req,res){
  if(res&&res.ok&&res.type==='basic'){
    var cp=res.clone();
    caches.open(CACHE).then(function(c){ c.put(req,cp); }).catch(function(){});
  }
  return res;
}
function matchCache(req){
  return caches.match(req,{ignoreSearch:true}).then(function(m){
    if(m||req.mode!=='navigate') return m;
    return caches.match('./').then(function(x){ return x||caches.match('index.html'); });
  });
}
self.addEventListener('fetch',function(e){
  var req=e.request, url;
  try{ url=new URL(req.url); }catch(_){ return; }
  if(req.method!=='GET') return;
  if(/(^|\.)supabase\.co$/i.test(url.hostname)) return;
  if(url.origin!==self.location.origin) return;
  if(req.headers.get('upgrade')==='websocket') return;
  /* 정적 아이콘 · 매니페스트는 캐시 우선 + 백그라운드 갱신 */
  if(/\.(png|svg|ico|woff2|webmanifest|json)$/i.test(url.pathname)){
    e.respondWith(matchCache(req).then(function(cached){
      var net=fetch(req).then(function(res){ return putCache(req,res); }).catch(function(){ return cached||Response.error(); });
      return cached||net;
    }));
    return;
  }
  /* 메인 HTML(4.6MB): 온라인 최신본 우선이되, 느린 모바일 망(1.5초 초과)에서 기존 캐시가 있으면 즉시 화면을 띄우고 뒤에서 캐시를 최신화 */
  e.respondWith(matchCache(req).then(function(cached){
    var done=false;
    var net=fetch(req,{cache:'no-cache'}).then(function(res){
      done=true;
      return putCache(req,res);
    });
    if(!cached) return net.catch(function(){ return Response.error(); });
    return new Promise(function(resolve){
      var tm=setTimeout(function(){ if(!done) resolve(cached); },NET_TIMEOUT);
      net.then(function(res){ clearTimeout(tm); resolve(res); },function(){ clearTimeout(tm); resolve(cached); });
    });
  }));
});
self.addEventListener('message',function(e){ if(e.data==='wsm-clear'){ caches.keys().then(function(ks){ return Promise.all(ks.map(function(k){ return caches.delete(k); })); }); } });
