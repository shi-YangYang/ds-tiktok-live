//! The desktop owns both the log and the Windows Python process. An installer
//! that never reaches its first instruction must still leave a useful diagnosis.
use std::{
    fs::{self, File, OpenOptions},
    io::Write,
    os::windows::process::CommandExt,
    path::Path,
    process::{Child, Command, ExitStatus, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};

pub(crate) const LOG: &str = "voice-install.log";

#[derive(Debug)]
pub(crate) struct Failure {
    pub message: String,
    pub logged: bool,
}

fn record(log: &mut File, message: String) -> Failure {
    let logged = writeln!(log, "安装失败：{message}").is_ok();
    Failure { message, logged }
}

pub(crate) struct Job {
    pub child: Child,
    log: File,
    pub cancelled: bool,
}

pub(crate) fn start(service: &Path, runtime: &Path) -> Result<Job, Failure> {
    let path = runtime.join(LOG);
    let write_error = |e: std::io::Error| Failure {
        message: format!("安装日志写入失败：{e}。请检查数据目录的写入权限和剩余空间。"),
        logged: false,
    };
    fs::create_dir_all(runtime).map_err(write_error)?;
    if fs::symlink_metadata(&path).is_ok_and(|m| !m.is_file()) {
        return Err(Failure {message: "安装日志写入失败：数据目录里的 voice-install.log 不是普通文件。请移走该同名项后重试。".into(), logged: false});
    }
    let mut log = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(write_error)?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    writeln!(log, "\n=== 开始安装温柔声库 · {now} ===").map_err(write_error)?;

    let launch = || -> Result<Child, String> {
        let python = service.join("python/python.exe");
        let entry = service.join("scripts/setup_gentle.py");
        if !python.is_file() || !service.join("python/runtime-id.txt").is_file() {
            return Err("缺少内置 Python 文件，请用 ds-live 安装包修复软件。".into());
        }
        if !entry.is_file() || !service.join("scripts/gentle_assets.py").is_file() {
            return Err("缺少声库下载脚本，请用 ds-live 安装包修复软件。".into());
        }
        let system =
            std::env::var_os("SystemRoot").ok_or("未找到 Windows 系统目录，无法检查运行组件。")?;
        let system = Path::new(&system).join("System32");
        for dll in ["vcruntime140_1.dll", "msvcp140.dll"] {
            if !system.join(dll).is_file() {
                return Err(format!(
                    "缺少 {dll}。请安装 Microsoft Visual C++ v14 x64 运行库后重试。"
                ));
            }
        }
        let output = || {
            log.try_clone()
                .map(Stdio::from)
                .map_err(|e| format!("无法连接安装日志：{e}"))
        };
        let mut cmd = Command::new(python);
        cmd.arg("-u")
            .arg(&entry)
            .current_dir(service)
            .env("FISH_RUNTIME", runtime)
            .env("FISH_DESKTOP", "1")
            .env_remove("PYTHONHOME")
            .env_remove("PYTHONPATH")
            .env("PYTHONNOUSERSITE", "1")
            .env("PYTHONDONTWRITEBYTECODE", "1")
            .env("PYTHONUTF8", "1")
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUNBUFFERED", "1")
            .env("UV_PYTHON_DOWNLOADS", "never")
            .env("UV_NO_PROGRESS", "1")
            .env("PIP_PROGRESS_BAR", "off")
            .stdin(Stdio::null())
            .stdout(output()?)
            .stderr(output()?)
            .creation_flags(0x08000000); // CREATE_NO_WINDOW: progress and cancellation live in settings.
        cmd.spawn()
            .map_err(|e| format!("内置 Python 启动失败：{e}。请检查软件安装文件。"))
    };
    match launch() {
        Ok(child) => Ok(Job {
            child,
            log,
            cancelled: false,
        }),
        Err(message) => Err(record(&mut log, message)),
    }
}

impl Job {
    pub fn finish(&mut self, status: Result<ExitStatus, String>) -> Result<(), Failure> {
        if self.cancelled {
            let _ = writeln!(self.log, "用户取消下载。");
            return Ok(());
        }
        let message = match status {
            Ok(s) if s.success() => {
                let _ = writeln!(self.log, "安装程序正常结束（退出码 0）。");
                return Ok(());
            }
            Ok(s) => {
                let reason = match s.code().map(|c| c as u32) {
                    Some(22) => "内置 Python 环境检查失败，请用安装包修复软件。",
                    Some(31) => "语音引擎下载或校验失败，请检查网络后重试。",
                    Some(32) => "播音运行组件安装失败。",
                    Some(33) => "声库文件下载或校验失败，请检查网络和磁盘空间后重试。",
                    Some(0xc0000135) => {
                        "Windows 未找到内置 Python 所需的 DLL，请修复安装并检查运行库。"
                    }
                    _ => "声库安装进程提前退出。",
                };
                match s.code() {
                    Some(code) => format!("{reason}（退出码 {}）", code as u32),
                    None => reason.into(),
                }
            }
            Err(e) => e,
        };
        Err(record(&mut self.log, message))
    }
}
