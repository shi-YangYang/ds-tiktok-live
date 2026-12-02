@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
if not defined FISH_RUNTIME (
  echo 请在直播设置中点击「下载模型」。
  exit /b 1
)
set "log=%FISH_RUNTIME%\model-install.log"
echo 模型安装 > "%log%"
if not exist "%SystemRoot%\System32\vcruntime140_1.dll" goto novc
if not exist "%SystemRoot%\System32\msvcp140.dll" goto novc
set "FISH_DESKTOP=1"
set "PYTHONHOME="
set "PYTHONPATH="
set "PYTHONNOUSERSITE=1"
set "PYTHONDONTWRITEBYTECODE=1"
set "PYTHONUTF8=1"
set "UV_PYTHON_DOWNLOADS=never"
if not exist "%~dp0python\python.exe" goto repair
if not exist "%~dp0python\runtime-id.txt" goto repair
"%~dp0python\python.exe" -c "import sys,sysconfig,venv,ensurepip;sys.exit(sysconfig.get_platform()!='win-amd64')" 2>> "%log%" || goto repair
echo 正在下载本机回复模型……
"%~dp0node.exe" "%~dp0scripts\model.mjs" || goto model_failed
echo 正在安装语音模型和运行组件……
"%~dp0python\python.exe" "%~dp0scripts\setup_gentle.py" 2>> "%log%" || exit /b 1
echo 安装完成。
exit /b 0
:model_failed
echo 本机回复模型下载或校验失败，请检查网络后重试。 >> "%log%"
exit /b 1
:repair
echo 内置 Python 环境不完整，请重新运行大肥鱼安装包修复。 >> "%log%"
exit /b 22
:novc
echo 请安装 Microsoft Visual C++ v14 x64 运行库：https://aka.ms/vc14/vc_redist.x64.exe >> "%log%"
exit /b 21
