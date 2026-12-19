# Supabase 서버 함수 기록

배포된 Edge Function의 소스를 기록으로 남겨요. 이 폴더를 고쳐도 자동 배포되지는 않아요.

- `functions/admin/index.ts`: 운영(web-slide-maker) admin 함수, 2026-12-19 v19 배포본
- `functions/admin-beta/index.ts`: 베타(web-slide-maker-beta) admin 함수, 2026-12-19 v8 배포본

2026-12-19 변경: 요청 주소 허용 목록에 webbyslide.com, www.webbyslide.com, webby-rose.vercel.app 추가 (github.io 유지).
