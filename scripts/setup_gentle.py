"""Install the Apple Silicon CPU runtime without modifying the publisher's Windows launcher."""
from pathlib import Path
import concurrent.futures, hashlib, os, shutil, subprocess, sys, tempfile
from gentle_assets import main as weights
ROOT=Path(__file__).resolve().parents[1]; R=ROOT/'.runtime'; R.mkdir(exist_ok=True)
PYENV=R/'feiyu-env';ENGINE=R/'feiyu-engine';ENGINE.mkdir(exist_ok=True)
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
   dest.mkdir(parents=True,exist_ok=True);subprocess.run(['tar','-xzf',str(archive),'-C',str(dest),'--strip-components','1'],check=True)
   if not (dest/entry).is_file():raise ValueError('missing source file: '+entry)
   marker.write_text(sig)
def dependencies():
 py=PYENV/'bin/python'
 if not py.is_file():
  paths=[os.environ.get('FISH_PYTHON'),shutil.which('python3.12'),shutil.which('python3.11'),sys.executable]+[str(x) for x in Path.home().glob('.local/share/uv/python/cpython-3.1[12]*-macos-aarch64-none/bin/python3')]
  exe=next((p for p in paths if p and subprocess.run([p,'-c','import sys; sys.exit(not ((3,11)<=sys.version_info[:2]<=(3,12)))']).returncode==0),None)
  if not exe:raise SystemExit('请安装 Python 3.11 或 3.12，或用 FISH_PYTHON 指定解释器。')
  subprocess.run([exe,'-m','venv',str(PYENV)],check=True)
 index=os.environ.get('FISH_PYPI','https://pypi.tuna.tsinghua.edu.cn/simple')
 if not (PYENV/'bin/uv').exists():subprocess.run([str(py),'-m','pip','install','-i',index,'uv'],check=True)
 subprocess.run([str(PYENV/'bin/uv'),'pip','install','--system-certs','--default-index',index,'--python',str(py),'-r',str(ROOT/'scripts/gentle-requirements.txt')],check=True)
if __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
  jobs=[pool.submit(fn) for fn in [sources,dependencies,weights]]
  for j in jobs:j.result()
 print('温柔播音安装完毕。重启电台即可载入 C3。')
