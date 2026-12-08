"""Install an isolated native Python runtime for the local Gentle C3 worker."""
from pathlib import Path
import concurrent.futures, hashlib, json, os, shutil, subprocess, sys, tarfile, tempfile, traceback
from gentle_assets import main as weights
ROOT=Path(__file__).resolve().parents[1]; R=Path(os.environ.get('FISH_RUNTIME') or ROOT/'.runtime'); R.mkdir(parents=True,exist_ok=True)
DESKTOP=sys.platform in ('win32','darwin') and os.environ.get('FISH_DESKTOP')=='1' and os.environ.get('FISH_DESKTOP_SOURCE')!='1'
# Leave environments from older installers alone: their launcher may still point
# to an unrelated system Python. The model and voice data are shared unchanged.
PYENV=R/('feiyu-desktop-env' if DESKTOP else 'feiyu-env')
ENGINE=R/'feiyu-engine';ENGINE.mkdir(exist_ok=True)
SOURCES=[
 ('https://codeload.github.com/FunAudioLLM/CosyVoice/tar.gz/074ca6dc9e80a2f424f1f74b48bdd7d3fea531cc','10c587f0853db27667a64a0a2dc0788b1c782cdab223682691db78702082a550',ENGINE/'CosyVoice','cosyvoice/cli/cosyvoice.py'),
 ('https://codeload.github.com/shivammehta25/Matcha-TTS/tar.gz/dd9105b34bf2be2230f4aa1e4769fb586a3c824e','59c43afae79110e4057eaa43f45b5558b556435da8fc85eab83f0c819ba3358d',ENGINE/'CosyVoice'/'third_party/Matcha-TTS','matcha/models/components/flow_matching.py')]
def sources():
 for url,sig,dest,entry in SOURCES:
  marker=dest/'.whale-source'
  if (dest/entry).is_file() and marker.is_file() and marker.read_text()==sig:continue
  with tempfile.TemporaryDirectory(dir=R) as d:
   archive=Path(d)/'src.tgz';subprocess.run(['curl','-fsSL','--retry','2','-o',str(archive),url],check=True)
   if hashlib.sha256(archive.read_bytes()).hexdigest()!=sig:raise ValueError('engine source hash mismatch')
   # Only the Python package and its license are needed for inference. The
   # optional training examples include symlinks not creatable on stock Windows.
   package=entry.split('/')[0]
   with tarfile.open(archive,'r:gz') as tar:
    for member in tar:
     parts=member.name.split('/')[1:]
     if not member.isfile() or not parts or any(v in ('','..','.') or ':' in v or '\\' in v for v in parts):continue
     if parts[0] not in (package,'LICENSE'):continue
     out=dest.joinpath(*parts);out.parent.mkdir(parents=True,exist_ok=True)
     with tar.extractfile(member) as src,out.open('wb') as f:shutil.copyfileobj(src,f)
   if not (dest/entry).is_file():raise ValueError('missing source file: '+entry)
   marker.write_text(sig)
def dependencies():
 win=os.name=='nt'
 py=PYENV/('Scripts/python.exe' if win else 'bin/python')
 uv=PYENV/('Scripts/uv.exe' if win else 'bin/uv')
 if DESKTOP:
  home=(ROOT/'python').resolve()
  bundled_python=home/('python.exe' if win else 'bin/python3')
  if Path(sys.executable).resolve()!=bundled_python.resolve():
   raise RuntimeError('请从大肥鱼的设置窗口准备资源。')
  revision=(home/'runtime-id.txt').read_text(encoding='ascii').strip()
  if len(revision)!=64 or any(c not in '0123456789abcdef' for c in revision):raise RuntimeError('内置运行环境不完整，请修复安装。')
  signature={'home':str(home),'revision':revision}
  stamp=PYENV/'.whale-python.json'
  try: compatible=json.loads(stamp.read_text(encoding='utf-8'))==signature
  except (OSError,ValueError): compatible=False
  if not compatible or not py.is_file():
   # Only this app-owned virtualenv can be rebuilt, never models, voice
   # weights, settings, or the user's previous system-linked environment.
   subprocess.run([sys.executable,'-m','venv','--clear',str(PYENV)],check=True)
  subprocess.run([str(py),'-I','-c','import os,sys;sys.exit(not os.path.samefile(sys.base_prefix,sys.argv[1]))',str(home)],check=True)
 elif not py.is_file():
  paths=[os.environ.get('FISH_PYTHON'),sys.executable,shutil.which('python3.12'),shutil.which('python3.11')]+[str(x) for x in Path.home().glob('.local/share/uv/python/cpython-3.1[12]*-macos-aarch64-none/bin/python3')]
  exe=next((p for p in paths if p and subprocess.run([p,'-c','import sys; sys.exit(not ((3,11)<=sys.version_info[:2]<=(3,12)))']).returncode==0),None)
  if not exe:raise SystemExit('请安装 Python 3.11 或 3.12，或用 FISH_PYTHON 指定解释器。')
  subprocess.run([exe,'-m','venv',str(PYENV)],check=True)
 index=os.environ.get('FISH_PYPI','https://pypi.tuna.tsinghua.edu.cn/simple')
 if not uv.exists():subprocess.run([str(py),'-m','pip','install','-i',index,'uv'],check=True)
 # Base voice installation must never select a CUDA wheel from a mirror or
 # UV_TORCH_BACKEND=auto. Optional Windows GPU wheels have their own download
 # action, byte progress and isolated overlay in gentle_cuda.py.
 subprocess.run([str(uv),'pip','install','--system-certs','--torch-backend','cpu','--default-index',index,'--python',str(py),'-r',str(ROOT/'scripts/gentle-requirements.txt')],check=True)
 if DESKTOP:
  pending=stamp.with_suffix('.tmp')
  pending.write_text(json.dumps(signature),encoding='utf-8')
  os.replace(pending,stamp)
if __name__=='__main__':
 if DESKTOP:
  try:
   import ensurepip, sysconfig, venv
   expected=ROOT/'python'/('python.exe' if os.name=='nt' else 'bin/python3')
   correct_platform=sysconfig.get_platform()=='win-amd64' if os.name=='nt' else sys.platform=='darwin' and sysconfig.get_platform().endswith('-arm64')
   if not correct_platform or Path(sys.executable).resolve()!=expected.resolve():
    raise RuntimeError('需要安装包自带的对应架构 Python')
  except Exception:
   traceback.print_exc();sys.exit(22)
 # Tag the failing stage rather than collapsing curl, pip and model checks into exit 1.
 stages=[('语音引擎',sources,31),('播音运行组件',dependencies,32),('声库文件',weights,33)]
 code=0
 with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
  jobs={}
  for label,fn,status in stages:
   print(f'[{label}] 开始',flush=True)
   jobs[pool.submit(fn)]=(label,status)
  for job in concurrent.futures.as_completed(jobs):
   label,status=jobs[job]
   try:job.result()
   except (Exception,SystemExit):
    print(f'[{label}] 失败',file=sys.stderr,flush=True);traceback.print_exc()
    code=code or status
   else:print(f'[{label}] 完成',flush=True)
 if code:sys.exit(code)
 print('语音模型和运行组件已安装。')
