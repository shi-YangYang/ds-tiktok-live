// The listening address is delivered over our child's private stdout, never
// inferred from an open port. Closing the private stdin lets Node stop its
// room browser, voice worker and shift timer cleanly before the parent exits.
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::{
    fs::{self, File},
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{mpsc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

#[derive(Clone)]
pub struct Paths {
    service: PathBuf,
    runtime: PathBuf,
    actor: PathBuf,
}
impl Paths {
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let runtime = app
            .path()
            .app_local_data_dir()
            .map_err(|e| e.to_string())?
            .join("runtime");
        #[cfg(not(windows))]
        #[cfg(debug_assertions)]
        {
            // On the source checkout, native developers can reuse the installed
            // assets explicitly without pointing the shell at an existing server.
            if let Some(source) = std::env::var_os("FISH_DESKTOP_DEV_SERVICE") {
                let service = PathBuf::from(source)
                    .canonicalize()
                    .map_err(|e| e.to_string())?;
                let runtime = std::env::var_os("FISH_RUNTIME")
                    .map(PathBuf::from)
                    .unwrap_or(runtime);
                let actor = std::env::var_os("FISH_ACTOR_DIR")
                    .map(PathBuf::from)
                    .unwrap_or_else(|| service.join(".runtime/work-whale"));
                return Ok(Self {
                    service,
                    runtime,
                    actor,
                });
            }
        }
        let service = app
            .path()
            .resource_dir()
            .map_err(|e| e.to_string())?
            .join("service");
        let actor = service.join("actor");
        Ok(Self {
            service,
            runtime,
            actor,
        })
    }
}
#[derive(Default)]
pub struct Backend {
    pub port: Mutex<Option<u16>>,
    child: Mutex<Option<Child>>,
    #[cfg(windows)]
    installing: Mutex<Option<Child>>,
    pub windows: Mutex<()>,
}
fn ready_port(line: &str) -> Option<u16> {
    line.strip_prefix("FISH_READY http://127.0.0.1:")?
        .parse::<u16>()
        .ok()
        .filter(|p| *p > 0)
}
impl Backend {
    pub fn launch(&self, paths: &Paths) -> Result<u16, String> {
        fs::create_dir_all(&paths.runtime).map_err(|e| format!("无法创建工位数据目录：{e}"))?;
        let log_path = paths.runtime.join("desktop-service.log");
        let mut log = File::create(&log_path).map_err(|e| format!("无法写入服务日志：{e}"))?;
        let node = if cfg!(windows) {
            paths.service.join("node.exe")
        } else {
            PathBuf::from("node")
        };
        let mut cmd = Command::new(node);
        cmd.current_dir(&paths.service)
            .arg(paths.service.join("server.mjs"))
            .env("FISH_DESKTOP", "1")
            .env("FISH_PORT", "0")
            .env("FISH_RUNTIME", &paths.runtime)
            .env("FISH_ACTOR_DIR", &paths.actor)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::from(log.try_clone().map_err(|e| e.to_string())?));
        #[cfg(windows)]
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW: the program window is the only capture target
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("不能启动内置服务，请检查程序安装目录或重新安装。\n{e}"))?;
        let output = child.stdout.take().ok_or("缺少服务输出管道")?;
        *self.child.lock().unwrap() = Some(child);
        let (tx, rx) = mpsc::sync_channel(1);
        thread::spawn(move || {
            let mut tx = Some(tx);
            for line in BufReader::new(output).lines().map_while(Result::ok) {
                if let Some(port) = ready_port(&line) {
                    if let Some(tx) = tx.take() {
                        let _ = tx.send(port);
                    }
                }
                let _ = writeln!(log, "{line}");
            }
        });
        let port = rx
            .recv_timeout(Duration::from_secs(45))
            .map_err(|_| format!("内置服务未能启动。请查看日志：\n{}", log_path.display()))?;
        *self.port.lock().unwrap() = Some(port);
        Ok(port)
    }
    pub fn exited(&self) -> bool {
        self.child
            .lock()
            .unwrap()
            .as_mut()
            .is_some_and(|p| matches!(p.try_wait(), Ok(Some(_))))
    }
    pub fn stop(&self) {
        self.port.lock().unwrap().take();
        if let Some(mut child) = self.child.lock().unwrap().take() {
            drop(child.stdin.take());
            let deadline = Instant::now() + Duration::from_secs(5);
            loop {
                if matches!(child.try_wait(), Ok(Some(_))) {
                    break;
                }
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    break;
                }
                thread::sleep(Duration::from_millis(50));
            }
        }
    }
    #[cfg(windows)]
    pub fn install(&self, paths: &Paths) -> Result<(), String> {
        let mut task = self.installing.lock().unwrap();
        if let Some(running) = task.as_mut() {
            if running.try_wait().map_err(|e| e.to_string())?.is_none() {
                return Err("资源准备窗口已经打开，请在那个窗口中查看进度。".into());
            }
        }
        if !paths.service.join("install-models.cmd").is_file() {
            return Err("安装包缺少资源准备工具，请重新安装软件。".into());
        }
        // The install path and data path are not interpreted as shell text.
        // Only this fixed packaged command can run from the settings window.
        let cmd = PathBuf::from(std::env::var_os("SystemRoot").ok_or("找不到 Windows 系统目录")?)
            .join("System32/cmd.exe");
        *task = Some(
            Command::new(cmd)
                .args(["/d", "/c", "install-models.cmd"])
                .current_dir(&paths.service)
                .env("FISH_RUNTIME", &paths.runtime)
                .creation_flags(0x00000010)
                .spawn()
                .map_err(|e| format!("打开资源准备工具失败：{e}"))?,
        );
        Ok(())
    }
    #[cfg(not(windows))]
    pub fn install(&self, _paths: &Paths) -> Result<(), String> {
        Err("资源准备工具仅在 Windows 安装包中提供。".into())
    }
}
#[cfg(test)]
mod tests {
    #[test]
    fn accepts_only_child_port_records() {
        use super::ready_port;
        assert_eq!(ready_port("FISH_READY http://127.0.0.1:51472"), Some(51472));
        for line in [
            "FISH_READY http://localhost:80",
            "FISH_READY http://127.0.0.1:0",
            "FISH_READY http://127.0.0.1:81/stage",
            "http://127.0.0.1:80",
            "FISH_READY http://127.0.0.1:70000",
        ] {
            assert_eq!(ready_port(line), None);
        }
    }
}
