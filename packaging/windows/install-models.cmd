@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
if not defined FISH_RUNTIME (
  echo 请从大肥鱼设置窗口打开此安装器，以使用正确的数据目录。
  goto failed
)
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
"%~dp0python\python.exe" -c "import sys,sysconfig,venv,ensurepip;sys.exit(sysconfig.get_platform()!='win-amd64')" || goto repair
echo 正在安装对话模型与温柔版声库。可关闭后重新执行以继续。
echo 数据目录："%FISH_RUNTIME%"
"%~dp0node.exe" "%~dp0scripts\model.mjs" || goto failed
"%~dp0python\python.exe" "%~dp0scripts\setup_gentle.py"
if errorlevel 1 goto failed
echo 完成。请关闭直播设置并重新启动软件。
pause
exit /b 0
:repair
echo 软件内置的 Python 运行环境缺失或损坏，请重新运行大肥鱼安装包修复。
goto failed
:novc
echo 需要 Microsoft Visual C++ v14 x64 运行库。请安装后重试：
echo https://aka.ms/vc14/vc_redist.x64.exe
:failed
echo 未安装完成。请查看上方的错误说明。
pause
exit /b 1
