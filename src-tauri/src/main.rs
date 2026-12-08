#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod service;
#[cfg(all(windows, not(debug_assertions)))]
mod voice_install;

use service::{Backend, Paths};
use std::{sync::Mutex, thread, time::Duration};
use tauri::{
    webview::{NewWindowResponse, PageLoadEvent},
    AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

const PROGRAM: &str = "【大肥鱼】";
const SETTINGS: &str = "ds-live";
const SETTINGS_WIDTH: f64 = 1280.;
const SETTINGS_HEIGHT: f64 = 820.;
const WEBVIEW_ARGS: &str = "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";

fn official_link(raw: &str) -> Option<Url> {
    let url = Url::parse(raw).ok()?;
    let host = url.host_str()?;
    let domains = ["douyin.com", "open-douyin.com", "douyinpic.com", "douyincdn.com", "douyinstatic.com", "draftstatic.com", "byteimg.com", "bytedance.com", "amemv.com", "volces.com", "volccdn.com", "ibytedtos.com"];
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some()
        || !domains.iter().any(|d| host == *d || host.ends_with(&format!(".{d}"))) { return None; }
    Some(url)
}
fn open_official_link(raw: &str) -> Result<(), String> {
    let url = official_link(raw).ok_or("只允许打开抖音官方 HTTPS 链接。")?;
    #[cfg(target_os = "macos")]
    let mut command = std::process::Command::new("/usr/bin/open");
    #[cfg(windows)]
    let mut command = std::process::Command::new(std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into())).join("explorer.exe"));
    #[cfg(not(any(windows, target_os = "macos")))]
    let mut command = std::process::Command::new("xdg-open");
    command.arg(url.as_str()).spawn().map_err(|_| "无法打开系统浏览器，请复制链接。".to_string())?;
    Ok(())
}

#[cfg(test)]
mod official_link_tests {
    use super::official_link;
    #[test]
    fn only_official_https_links() {
        assert!(official_link("https://lf-aihub.douyinpic.com/guide.md").is_some());
        for url in ["file:///etc/passwd", "http://open.douyin.com/", "https://douyin.com.evil.test/", "https://user:secret@open.douyin.com/", "https://127.0.0.1/", "https://172.16.0.1/", "https://example.com/"] {
            assert!(official_link(url).is_none(), "{url}");
        }
    }
}

#[derive(Default)]
struct Diagnostic(Mutex<Option<String>>);

fn reveal(win: &WebviewWindow) {
    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_focus();
}
fn tell(win: &WebviewWindow, message: &str) {
    let literal = serde_json::to_string(message).unwrap();
    let _ = win.eval(format!(
        "window.dispatchEvent(new CustomEvent('fish-desktop-notice',{{detail:{{message:{literal}}}}}));"
    ));
}
fn render_error(win: &WebviewWindow, message: &str) {
    let literal = serde_json::to_string(message).unwrap();
    let _=win.eval(format!("if(document.getElementById('heading')){{document.getElementById('heading').textContent='ds-live 启动失败';document.getElementById('status').textContent={literal};}}"));
}
fn bootstrap(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(w) = app.get_webview_window("startup") {
        return Ok(w);
    }
    WebviewWindowBuilder::new(app, "startup", WebviewUrl::App("index.html".into()))
        .title("ds-live · 启动")
        .inner_size(470., 240.)
        .center()
        .resizable(true)
        .additional_browser_args(WEBVIEW_ARGS)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_page_load(|win, ev| {
            if ev.event() == PageLoadEvent::Finished {
                let state = win.state::<Diagnostic>();
                if let Some(msg) = state.0.lock().unwrap().as_deref() {
                    render_error(&win, msg);
                };
            }
        })
        .build()
}
fn failure(app: &AppHandle, message: String) {
    *app.state::<Diagnostic>().0.lock().unwrap() = Some(message.clone());
    if let Ok(w) = bootstrap(app) {
        render_error(&w, &message);
        reveal(&w);
    }
}

fn trusted(url: &Url, port: u16) -> bool {
    url.scheme() == "http"
        && url.host_str() == Some("127.0.0.1")
        && url.port() == Some(port)
        && url.username().is_empty()
        && url.password().is_none()
}
#[derive(Clone, Copy, PartialEq)]
enum Panel {
    Stage,
    Settings,
}
fn sync_stage_state(app: &AppHandle) {
    // Look up the live handle on the UI thread, not a snapshot captured by the
    // worker that opened it. A native close can win the race with that worker.
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(settings) = handle.get_webview_window("settings") {
            let visible = handle.get_webview_window("stage").is_some();
            let _ = settings.eval(format!(
                "window.__FISH_STAGE_VISIBLE__={visible};window.dispatchEvent(new CustomEvent('fish-stage-visibility',{{detail:{visible}}}));"
            ));
        }
    });
}
fn show_panel(app: &AppHandle, which: Panel, port: u16) -> Result<(), String> {
    let state = app.state::<Backend>();
    // Concurrent clicks must never build two program windows.
    let _unique = state.windows.lock().unwrap();
    if *state.port.lock().unwrap() != Some(port) {
        return Err("本机服务已退出，请重新启动软件。".into());
    }
    if which == Panel::Stage && app.get_webview_window("settings").is_none() {
        return Err("直播设置已关闭。".into());
    }
    let (id, path, title) = match which {
        Panel::Stage => ("stage", "/stage?capture=window", PROGRAM),
        Panel::Settings => ("settings", "/settings", SETTINGS),
    };
    if let Some(w) = app.get_webview_window(id) {
        reveal(&w);
        return Ok(());
    }
    let url = Url::parse(&format!("http://127.0.0.1:{port}{path}")).map_err(|e| e.to_string())?;
    let handle = app.clone();
    let mut builder = WebviewWindowBuilder::new(app, id, WebviewUrl::External(url))
        .title(title)
        .additional_browser_args(WEBVIEW_ARGS)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_document_title_changed(move |win, _| {
            let _ = win.set_title(title);
        })
        .on_navigation(move |url| {
            if !trusted(url, port) {
                return false;
            }
            let bare = url.query().is_none() && url.fragment().is_none();
            match (which, url.path()) {
                (Panel::Settings, "/desktop-ui/open-official-link") => {
                    if let Some((_, target)) = url.query_pairs().find(|(k, _)| k == "url") {
                        if let Err(e) = open_official_link(&target) {
                            if let Some(settings) = handle.get_webview_window("settings") { tell(&settings, &e); }
                        }
                    }
                    false
                }
                (Panel::Settings, "/settings") | (Panel::Stage, "/stage") => true,
                // Some engines send subframe navigations to this hook. A silent
                // preview is a regular document, never a request for a new stage.
                (Panel::Settings, "/stage") if url.query() == Some("monitor=1") => true,
                #[cfg(any(target_os = "macos", windows))]
                (Panel::Settings, "/desktop-ui/pick-agent-workspace") if bare => {
                    if let Some(win) = handle.get_webview_window("settings") {
                        // This picker only returns a suggestion. The user still confirms
                        // the exact directory in the settings form before creating a session.
                        let _ = handle.run_on_main_thread(move || {
                            let picked = rfd::FileDialog::new().set_parent(&win)
                                .set_title("打开工作区").pick_folder()
                                .and_then(|p| p.into_os_string().into_string().ok());
                            if let Ok(detail) = serde_json::to_string(&picked) {
                                let _ = win.eval(format!("window.dispatchEvent(new CustomEvent('fish-agent-workspace-picked',{{detail:{detail}}}));"));
                            }
                        });
                    }
                    false
                }
                (Panel::Settings, "/desktop-ui/toggle-fullscreen") if bare => {
                    if let Some(win) = handle.get_webview_window("settings") {
                        thread::spawn(move || {
                            if let Err(error) = win.is_fullscreen().and_then(|full| win.set_fullscreen(!full)) {
                                tell(&win, &format!("无法切换全屏：{error}"));
                            }
                        });
                    }
                    false
                }
                (Panel::Settings, "/desktop-ui/stage-state") if bare => {
                    sync_stage_state(&handle);
                    false
                }
                (
                    Panel::Settings,
                    action @ ("/desktop-ui/show-stage"
                    | "/desktop-ui/close-stage"
                    | "/desktop-ui/stage-fit"
                    | "/desktop-ui/stage-1080"),
                ) if bare => {
                    let app = handle.clone();
                    let action = action.to_owned();
                    thread::spawn(move || {
                        let result = match action.as_str() {
                            "/desktop-ui/show-stage" => show_panel(&app, Panel::Stage, port),
                            _ => match app.get_webview_window("stage") {
                                Some(stage) if action == "/desktop-ui/close-stage" => {
                                    // Destroyed publishes the actual close, including OS closes.
                                    match stage.destroy() {
                                        Ok(()) => return,
                                        Err(e) => Err(e.to_string()),
                                    }
                                }
                                Some(stage) => {
                                    resize_program(&stage, action == "/desktop-ui/stage-1080")
                                        .map_err(|e| e.to_string())
                                }
                                None => Ok(()),
                            },
                        };
                        sync_stage_state(&app);
                        if let Err(e) = result {
                            if let Some(settings) = app.get_webview_window("settings") {
                                tell(&settings, &e);
                            }
                        }
                    });
                    false
                }
                (
                    Panel::Settings,
                    action @ ("/desktop-ui/setup-resources"
                    | "/desktop-ui/cancel-voice-download"
                    | "/desktop-ui/open-voice-install-log"),
                ) if bare => {
                    let app = handle.clone();
                    let action = action.to_owned();
                    thread::spawn(move || {
                        let service = app.state::<Backend>();
                        if *service.port.lock().unwrap() != Some(port) {
                            return;
                        }
                        let result = match action.as_str() {
                            "/desktop-ui/cancel-voice-download" => service.cancel_download(),
                            "/desktop-ui/open-voice-install-log" => {
                                Paths::new(&app).and_then(|p| p.open_install_log())
                            }
                            _ => Paths::new(&app).and_then(|p| service.install(&p)),
                        };
                        if let Err(e) = result {
                            if let Some(w) = app.get_webview_window("settings") {
                                tell(&w, &e)
                            }
                        }
                    });
                    false
                }
                (Panel::Stage, "/desktop-ui/drag") if bare => {
                    if let Some(w) = handle.get_webview_window("stage") {
                        let _ = w.start_dragging();
                    }
                    false
                }
                _ => false,
            }
        });
    if which == Panel::Stage {
        builder=builder.decorations(false).shadow(false).inner_size(405.,720.).min_inner_size(216.,384.)
            .initialization_script("if (window === top) addEventListener('mousedown',e=>{if(e.altKey&&e.button===0){e.preventDefault();location.assign('/desktop-ui/drag')}},true)");
    } else {
        builder = builder.inner_size(SETTINGS_WIDTH, SETTINGS_HEIGHT).min_inner_size(420., 380.)
            .initialization_script("if(window===top) Object.defineProperty(window,'__FISH_NATIVE_SETTINGS__',{value:true});")
            .initialization_script("if (window === top) addEventListener('keydown', e => { if (e.key === 'F11') { e.preventDefault(); if (!e.repeat) location.assign('/desktop-ui/toggle-fullscreen'); } }, true);")
            .on_page_load(|win, page| {
                if page.event() == PageLoadEvent::Finished && page.url().path() == "/settings" {
                    sync_stage_state(win.app_handle());
                }
            });
    }
    #[cfg(debug_assertions)]
    {
        // Reload the same owned WebView (including WKWebView). There is no browser
        // chrome or external dev URL. A refresh never opens a second stage.
        builder = builder.initialization_script(
            "if (window === top) addEventListener('keydown', e => { if (e.key === 'F5' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r')) { e.preventDefault(); location.reload(); } }, true);",
        );
    }
    if let Ok(Some(m)) = app.primary_monitor() {
        let area = m.work_area();
        let scale = m.scale_factor();
        let x = area.position.x as f64 / scale;
        let y = area.position.y as f64 / scale;
        let width = area.size.width as f64 / scale;
        let height = area.size.height as f64 / scale;
        if which == Panel::Stage {
            let h = (height - 32.).clamp(384., 720.);
            let w = h * 9. / 16.;
            builder = builder.inner_size(w, h).position(
                x + (width - w - 16.).max(0.),
                y + ((height - h) / 2.).max(0.),
            );
        } else {
            let w = (width - 48.).clamp(420., SETTINGS_WIDTH);
            let h = (height - 68.).clamp(380., SETTINGS_HEIGHT);
            builder = builder.inner_size(w, h).position(
                x + ((width - w) / 2.).max(0.),
                y + ((height - h) / 2. - 16.).max(0.),
            );
        }
    }
    builder
        .build()
        .map(|_| ())
        .map_err(|e| format!("打开{title}失败：{e}"))
}
fn resize_program(win: &WebviewWindow, full: bool) -> tauri::Result<()> {
    let area = win.current_monitor()?.or(win.primary_monitor()?);
    let Some(m) = area else { return Ok(()) };
    let r = m.work_area();
    let margin = (16. * m.scale_factor()).round() as u32;
    // Physical units: 125% or 150% Windows scaling must not turn a
    // 1080×1920 broadcast into a different-sized capture source.
    let side = (r.size.width.saturating_sub(2 * margin) / 9)
        .min(r.size.height.saturating_sub(2 * margin) / 16)
        .max(1);
    let (w, h) = if full {
        (1080, 1920)
    } else {
        (9 * side, 16 * side)
    };
    let x = r.position.x + (r.size.width.saturating_sub(w) / 2) as i32;
    let y = r.position.y + (r.size.height.saturating_sub(h) / 2) as i32;
    win.set_position(tauri::PhysicalPosition::new(x, y))?;
    win.set_size(tauri::PhysicalSize::new(w, h))
}
fn focus_settings(app: &AppHandle) {
    // Setup is the only creator of the primary window, including when a second
    // instance arrives during startup or while the application is closing.
    if let Some(w) = app
        .get_webview_window("settings")
        .or_else(|| app.get_webview_window("startup"))
    {
        reveal(&w);
    }
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app,_,_| focus_settings(app)))
        .manage(Backend::default()).manage(Diagnostic::default())
        .setup(|app|{
            let app=app.handle().clone();
            thread::spawn(move||{
                let state=app.state::<Backend>();
                let launch=Paths::new(&app).and_then(|paths|state.launch(&paths))
                    .and_then(|p|show_panel(&app,Panel::Settings,p));
                if let Err(e)=launch{failure(&app,e);state.stop();return}
                loop{
                    thread::sleep(Duration::from_secs(1));
                    if state.exited(){
                        state.stop();
                        failure(&app,"内置服务已退出。请关闭此窗口并重新启动软件；启动日志位于应用数据目录下的 runtime/desktop-service.log。".into());
                        for id in ["stage","settings"]{if let Some(w)=app.get_webview_window(id){let _=w.destroy();}}
                        break
                    }
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!()).expect("无法创建 ds-live 桌面应用")
        .run(|app,event| match event {
            RunEvent::WindowEvent { label, event: WindowEvent::Destroyed, .. } if label == "stage" => {
                sync_stage_state(app);
            }
            RunEvent::WindowEvent { label, event: WindowEvent::Destroyed, .. } if label == "settings" => {
                // On a backend crash the diagnostic window replaces settings.
                // Otherwise closing the owner ends the stage and its service.
                if app.get_webview_window("startup").is_none() {
                    app.exit(0);
                }
            }
            RunEvent::Exit => app.state::<Backend>().stop(),
            _ => {}
        });
}
