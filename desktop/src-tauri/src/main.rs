// Webby 맥 앱: https://webbyslide.com 을 창 하나로 여는 껍데기.
// 화면과 기능은 모두 사이트에서 오므로, 업데이트는 main에 반영하면 끝나요.
// 사이트에는 앱 기능(파일 접근 등)을 열어 주지 않아요. capabilities 없음.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::webview::DownloadEvent;
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};

// 시작 주소는 desktop/dist/index.html 안의 HOME에 있어요 (https://webbyslide.com/).
use tauri_plugin_opener::OpenerExt;

/// 앱 창 안에서 열어도 되는 주소인지. 나머지 http(s) 주소는 기본 브라우저로 넘겨요.
fn stays_in_app(url: &Url) -> bool {
    match url.scheme() {
        "http" | "https" => {
            let host = url.host_str().unwrap_or("");
            host == "webbyslide.com"
                || host == "www.webbyslide.com"
                || host.ends_with(".supabase.co")
        }
        // blob:, data:, about: 같은 페이지 안쪽 주소는 그대로 둬요.
        _ => true,
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let downloads = app.path().download_dir().ok();
            // 먼저 앱 안의 안내 화면을 띄우고, 연결이 되면 webbyslide.com으로 넘어가요.
            // 연결이 안 되면 빈 화면 대신 '다시 시도' 버튼이 보여요.
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
            .title("Webby")
            .inner_size(1440.0, 900.0)
            .min_inner_size(960.0, 640.0)
            .on_navigation(move |url| {
                if stays_in_app(url) {
                    return true;
                }
                let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                false
            })
            .on_download(move |_webview, event| {
                if let DownloadEvent::Requested { destination, .. } = event {
                    // 내보내기·완성본 저장 파일은 '다운로드' 폴더로 받아요.
                    if let (Some(dir), Some(name)) =
                        (downloads.as_ref(), destination.file_name().map(|n| n.to_owned()))
                    {
                        *destination = dir.join(name);
                    }
                }
                true
            })
            .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Webby 앱을 시작하지 못했어요");
}
