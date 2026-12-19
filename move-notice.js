/* Webby 옛 주소 이동 안내 (2026-12-19)
   evan9852-star.github.io/webby/ 로 열었을 때만 뜨고, webbyslide.com에서는 아무것도 하지 않아요.
   기기(컴퓨터 · 아이폰/아이패드 · 안드로이드)에 따라 안내 문구가 달라요.
   index.html에 <script src="move-notice.js" defer></script> 한 줄만 넣으면 돼요. */
(function(){
  if (location.hostname !== 'evan9852-star.github.io') return;
  var path = location.pathname;
  if (path.indexOf('/webby/') !== 0 || path.indexOf('/webby/beta/') === 0) return;
  try { if (sessionStorage.getItem('wsm-move-later') === '1') return; } catch (_) {}

  var NEW = 'https://webbyslide.com/?install=1'; /* 새 주소의 설치 안내부터 보이게 */
  var ua = navigator.userAgent || '';
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var android = /Android/.test(ua);
  var standalone = false;
  try { standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (_) {}

  var save = '아직 클라우드에 올리지 않은 자료가 있으면 먼저 클라우드에 저장해 주세요' + (ios || android ? '.' : ' (⌘/Ctrl + S).');
  var steps;
  if (ios) {
    steps = [
      save,
      '[새 주소로 이동]을 누르면 사파리에서 webbyslide.com이 열려요. 로그인한 뒤 공유 버튼 → <b>홈 화면에 추가</b>를 눌러요.',
      '홈 화면의 옛 Webby 아이콘(X 표시)은 길게 눌러 <b>앱 삭제</b>(또는 북마크 삭제)로 지워요.'
    ];
  } else if (android) {
    steps = [
      save,
      '[새 주소로 이동]을 누르면 webbyslide.com이 열려요. 로그인한 뒤 크롬 메뉴(⋮) → <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 눌러요.',
      '홈 화면의 옛 Webby 아이콘(X 표시)은 길게 눌러 <b>제거</b>로 지워요.'
    ];
  } else {
    steps = [
      save,
      '[새 주소로 이동]을 누르면 webbyslide.com이 열려요. 로그인한 뒤 주소창 오른쪽의 <b>설치</b> 아이콘으로 다시 설치해요.',
      '옛 Webby 앱(X 표시)은 크롬 주소창에 chrome://apps 를 입력하고, 아이콘을 우클릭 → <b>Chrome에서 삭제</b>로 지워요. 이때 <b>데이터도 삭제</b> 체크는 꺼 주세요.'
    ];
  }

  function show(){
    if (document.getElementById('wsmMove')) return;
    var wrap = document.createElement('div');
    wrap.id = 'wsmMove';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'Webby 주소 변경 안내');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';
    var box = document.createElement('div');
    box.style.cssText = 'background:#fff;color:#222;max-width:460px;width:100%;border-radius:14px;padding:22px 20px;box-shadow:0 10px 40px rgba(0,0,0,.25);line-height:1.6;font-size:15px';
    var li = steps.map(function(s, i){ return '<li style="margin:0 0 8px">' + s + '</li>'; }).join('');
    box.innerHTML =
      '<div style="font-size:18px;font-weight:700;color:#F26522;margin:0 0 6px">Webby 주소가 바뀌었어요</div>' +
      '<div style="margin:0 0 12px;color:#555">이제 <b>webbyslide.com</b>에서 열어요. 이 옛 주소는 곧 닫혀요.</div>' +
      '<ol style="padding-left:20px;margin:0 0 16px">' + li + '</ol>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">' +
        '<button type="button" id="wsmMoveLater" style="font:inherit;padding:9px 14px;border-radius:9px;border:1px solid #ddd;background:#fff;color:#444;cursor:pointer">나중에</button>' +
        '<button type="button" id="wsmMoveGo" style="font:inherit;padding:9px 16px;border-radius:9px;border:0;background:#F26522;color:#fff;font-weight:600;cursor:pointer">새 주소로 이동</button>' +
      '</div>';
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    document.getElementById('wsmMoveLater').addEventListener('click', function(){
      try { sessionStorage.setItem('wsm-move-later', '1'); } catch (_) {}
      wrap.remove();
    });
    document.getElementById('wsmMoveGo').addEventListener('click', function(){
      if (standalone) { window.open(NEW, '_blank'); }
      else { location.href = NEW; }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show);
  else show();
})();
