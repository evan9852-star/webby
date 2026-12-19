# Webby 맥·윈도우 앱

https://webbyslide.com 을 창 하나로 여는 맥 앱이에요. 화면과 기능은 사이트에서 그대로 오기 때문에,
Webby 업데이트는 지금처럼 main에 스쿼시 앤 머지하면 앱에도 바로 반영돼요. 앱을 다시 만들 필요가 없어요.

## 설치 파일 만들기
- desktop/ 변경이 main에 반영되면 맥·윈도우 빌드가 돌고, 끝나면 download/ 폴더의 설치 파일이 자동으로 바뀌어요. 받는 주소는 그대로예요: https://webbyslide.com/download/Webby-mac.dmg, https://webbyslide.com/download/Webby-windows.exe
- GitHub → Actions → **Webby 맥 앱 빌드** → Run workflow (또는 이 폴더를 고친 커밋을 push).
- 끝나면 실행 화면 아래 Artifacts의 `Webby-mac`에서 .dmg를 받아요. 인텔·애플 실리콘 맥 둘 다 돼요.
- 앱 껍데기(이 폴더)를 바꿀 때만 다시 만들면 돼요.

## 동료 맥에 처음 설치할 때 (애플 서명 없음)
1. .dmg를 열고 Webby를 응용 프로그램 폴더로 끌어 놓아요.
2. Webby를 열면 "확인할 수 없음" 경고가 떠요. 완료를 눌러 닫아요.
3. 시스템 설정 → 개인정보 보호 및 보안 → 아래쪽 "Webby" 옆 **그래도 열기**를 누르고 암호를 넣어요.
   (macOS 14 이하는 Finder에서 Webby를 우클릭 → 열기로도 돼요.)
한 번 열고 나면 다음부터는 경고 없이 열려요.

## 알아둘 점
- 다른 사이트 링크는 기본 브라우저(사파리·크롬)로 열려요.
- 내려받는 파일은 '다운로드' 폴더에 저장돼요.
- 사이트에는 앱 기능(파일 접근 등)을 열어 주지 않아요.

## 윈도우
- GitHub → Actions → **Webby 윈도우 앱 빌드** → Artifacts의 `Webby-windows`에서 설치 파일(.exe)을 받아요.
- 관리자 권한 없이 내 계정에만 설치돼요.
- 서명이 없어서 처음 실행할 때 "Windows의 PC 보호" 창이 떠요. **추가 정보** → **실행**을 누르면 돼요.
- WebView2가 없는 PC면 설치 중에 자동으로 받아요(윈도우 10·11은 대부분 이미 있어요).
