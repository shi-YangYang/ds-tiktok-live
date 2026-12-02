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
use tauri::AppHandle;
#[cfg(not(debug_assertions))]
use tauri::Manager;

#[cfg(debug_assertions)]
const SERVICE_ENTRY: &str = "scripts/desktop-dev-service.mjs";
#[cfg(not(debug_assertions))]
const SERVICE_ENTRY: &str = "server.mjs";

#[derive(Clone)]
pub struct Paths {
    node: PathBuf,
    service: PathBuf,
    runtime: PathBuf,
    actor: PathBuf,
}

// Tauri canonicalizes the executable directory on Windows. Keep the same
// directory, but pass a Win32 spelling to child processes: Node 22's entry
// resolver can fail with "EISDIR, lstat 'D:'" for a verbatim drive path.
#[cfg(all(windows, any(not(debug_assertions), test)))]
fn child_dir(path: PathBuf) -> PathBuf {
    use std::{
        ffi::OsString,
        path::{Component, Prefix},
    };
    let mut parts = path.components();
    let Some(Component::Prefix(prefix)) = parts.next() else {
        return path;
    };
    let mut plain = match prefix.kind() {
        Prefix::VerbatimDisk(letter) => PathBuf::from(format!("{}:\\", char::from(letter))),
        Prefix::VerbatimUNC(host, share) => {
            let mut unc = OsString::from(r"\\");
            unc.push(host);
            unc.push(r"\");
            unc.push(share);
            PathBuf::from(unc)
        }
        _ => return path, // Ordinary paths and other device namespaces are not rewritten.
    };
    for part in parts {
        match part {
            Component::Normal(name) => plain.push(name),
            Component::RootDir => {}
            _ => return path,
        }
    }
    plain
}
#[cfg(all(not(windows), not(debug_assertions)))]
fn child_dir(path: PathBuf) -> PathBuf {
    path
}

impl Paths {
    // A source build (including on Windows) never looks in packaged resources.
    #[cfg(debug_assertions)]
    pub fn new(_app: &AppHandle) -> Result<Self, String> {
        let service = std::env::var_os("FISH_DESKTOP_DEV_SERVICE")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(".."));
        if !service.join(SERVICE_ENTRY).is_file() {
            return Err("未找到项目源码，请在项目目录运行 npm run dev。".into());
        }
        let node = std::env::var_os("FISH_DESKTOP_DEV_NODE")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("node"));
        let runtime = std::env::var_os("FISH_RUNTIME")
            .map(PathBuf::from)
            .unwrap_or_else(|| service.join(".runtime"));
        let actor = std::env::var_os("FISH_ACTOR_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| service.join(".runtime/work-whale"));
        Ok(Self {
            node,
            service,
            runtime,
            actor,
        })
    }

    #[cfg(not(debug_assertions))]
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let runtime =
            child_dir(app.path().app_local_data_dir().map_err(|e| e.to_string())?).join("runtime");
        let service =
            child_dir(app.path().resource_dir().map_err(|e| e.to_string())?).join("service");
        let actor = service.join("actor");
        let node = if cfg!(windows) {
            service.join("node.exe")
        } else {
            PathBuf::from("node")
        };
        Ok(Self {
            node,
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
    #[cfg(all(windows, not(debug_assertions)))]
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
        let mut cmd = Command::new(&paths.node);
        cmd.current_dir(&paths.service)
            .arg(paths.service.join(SERVICE_ENTRY))
            .env("FISH_DESKTOP", "1")
            .env(
                "FISH_DESKTOP_SOURCE",
                if cfg!(debug_assertions) { "1" } else { "0" },
            )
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
            .map_err(|e| format!("启动本机服务失败（{}）：{e}", paths.node.display()))?;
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
        #[cfg(all(windows, not(debug_assertions)))]
        if let Some(mut installer) = self.installing.lock().unwrap().take() {
            Self::cancel_installer(&mut installer);
        }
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
    #[cfg(all(windows, not(debug_assertions)))]
    fn setup_signal(&self, record: &[u8]) -> Result<(), String> {
        self.child
            .lock()
            .unwrap()
            .as_mut()
            .and_then(|child| child.stdin.as_mut())
            .ok_or("本机服务已关闭")?
            .write_all(record)
            .map_err(|e| format!("通知本机服务失败：{e}"))
    }

    #[cfg(all(windows, not(debug_assertions)))]
    fn cancel_installer(child: &mut Child) {
        if matches!(child.try_wait(), Ok(Some(_))) {
            return;
        }
        // Cancel only this owned cmd.exe and its descendants (curl, Python, etc.).
        // Keep the process handle alive until taskkill finishes; never select by image name.
        if let Some(root) = std::env::var_os("SystemRoot") {
            if let Ok(mut killer) = Command::new(PathBuf::from(root).join("System32/taskkill.exe"))
                .args(["/T", "/F", "/PID", &child.id().to_string()])
                .creation_flags(0x08000000)
                .spawn()
            {
                let deadline = Instant::now() + Duration::from_secs(2);
                while matches!(killer.try_wait(), Ok(None)) {
                    if Instant::now() >= deadline {
                        let _ = killer.kill();
                        let _ = killer.wait();
                        break;
                    }
                    thread::sleep(Duration::from_millis(25));
                }
            }
        }
        let _ = child.kill();
    }

    #[cfg(all(windows, not(debug_assertions)))]
    pub fn install(&self, paths: &Paths) -> Result<(), String> {
        {
            let mut task = self.installing.lock().unwrap();
            if task.is_some() || self.port.lock().unwrap().is_none() {
                return Ok(());
            }
            self.setup_signal(b"FISH_SETUP START\n")?;
            let spawn = || -> Result<Child, String> {
                if !paths.service.join("install-models.cmd").is_file() {
                    return Err("缺少声库下载工具，请修复安装。".into());
                }
                let cmd =
                    PathBuf::from(std::env::var_os("SystemRoot").ok_or("找不到 Windows 系统目录")?)
                        .join("System32/cmd.exe");
                // Only this packaged command runs; neither filesystem path becomes shell text.
                Command::new(cmd)
                    .args(["/d", "/c", "install-models.cmd"])
                    .current_dir(&paths.service)
                    .env("FISH_RUNTIME", &paths.runtime)
                    .creation_flags(0x00000010)
                    .spawn()
                    .map_err(|e| format!("打开声库下载窗口失败：{e}"))
            };
            match spawn() {
                Ok(child) => *task = Some(child),
                Err(e) => {
                    self.setup_signal(b"FISH_SETUP FAILED\n")?;
                    return Err(e);
                }
            }
        }
        // This is the setup navigation's background thread. Never hold the install
        // or service mutex while waiting for a download; the owner can still close.
        loop {
            thread::sleep(Duration::from_millis(200));
            let mut task = self.installing.lock().unwrap();
            let Some(child) = task.as_mut() else {
                return Ok(());
            };
            let status = match child.try_wait() {
                Ok(None) => continue,
                Ok(Some(status)) => Ok(status),
                Err(e) => {
                    Self::cancel_installer(child);
                    Err(format!("未能读取声库下载结果：{e}"))
                }
            };
            task.take();
            // Serialize the terminal record with the next start. Exit 0 is emitted
            // only after the voice installer has finished successfully.
            if status.as_ref().is_ok_and(|s| s.success()) {
                return self.setup_signal(b"FISH_SETUP OK\n");
            }
            // Keep actionable causes in the resource center, not only a transient notice.
            self.setup_signal(match status.as_ref().ok().and_then(|s| s.code()) {
                Some(21) => b"FISH_SETUP FAILED VC\n",
                Some(22) => b"FISH_SETUP FAILED PYTHON\n",
                _ => b"FISH_SETUP FAILED\n",
            })?;
            return match status?.code() {
                Some(21) => Err("请安装 Microsoft Visual C++ v14 x64 运行库，再下载温柔声库。\nhttps://aka.ms/vc14/vc_redist.x64.exe".into()),
                Some(22) => Err("软件内置的 Python 环境不完整，请重新运行大肥鱼安装包修复。".into()),
                Some(1) => Err(format!("声库安装未完成。详情见：\n{}", paths.runtime.join("voice-install.log").display())),
                _ => Ok(()), // Closing the download console cancels it; settings offers retry.
            };
        }
    }
    #[cfg(debug_assertions)]
    pub fn install(&self, _paths: &Paths) -> Result<(), String> {
        Err("请在项目目录运行 npm run setup:voice 安装温柔声库。".into())
    }
    #[cfg(all(not(windows), not(debug_assertions)))]
    pub fn install(&self, _paths: &Paths) -> Result<(), String> {
        Err("此版本请按照 README 安装温柔声库。".into())
    }
}
#[cfg(test)]
mod tests {
    #[cfg(windows)]
    #[test]
    fn node_entry_keeps_drive_or_share_root() {
        use super::{child_dir, PathBuf};
        for (dir, expected) in [
            (r"\\?\D:\直播 工具\大肥鱼", r"D:\直播 工具\大肥鱼"),
            (r"\\?\D:\", r"D:\"),
            (r"C:\Program Files\大肥鱼", r"C:\Program Files\大肥鱼"),
            (r"\\?\UNC\server\share\工 位", r"\\server\share\工 位"),
            (r"\\.\pipe\whalewave", r"\\.\pipe\whalewave"),
        ] {
            let plain = child_dir(PathBuf::from(dir));
            assert_eq!(plain, PathBuf::from(expected));
            assert_eq!(
                plain.join("service").join("server.mjs"),
                PathBuf::from(expected).join("service").join("server.mjs")
            );
        }
    }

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
