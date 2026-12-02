"""Optional Windows CUDA wheels alongside, never on top of, the working CPU environment."""
import ctypes
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

VERSION = '2.8.0'
FLAVORS = ('cu126','cu128')

def wheel_for(version, major):
    # 2.8's cu128 wheels omit Maxwell/Pascal, and Blackwell needs cu128.
    if version < 12000 or major < 5 or (major >= 10 and version < 12080):
        return None
    return 'cu128' if version >= 12080 and major >= 7 else 'cu126'

def driver_flavor():
    if sys.platform != 'win32' or os.environ.get('FISH_VOICE_DEVICE') == 'cpu' or os.environ.get('CUDA_VISIBLE_DEVICES') in ('','-1'):
        return None
    try:
        # The Windows NVIDIA driver supplies nvcuda; no nvcc, toolkit or utility on PATH required.
        drv = ctypes.WinDLL('nvcuda.dll', winmode=0x800)
        version, count = ctypes.c_int(), ctypes.c_int()
        if drv.cuInit(0) or drv.cuDeviceGetCount(ctypes.byref(count)) or count.value < 1 or drv.cuDriverGetVersion(ctypes.byref(version)):
            return None
        dev, major = ctypes.c_int(), ctypes.c_int()
        if drv.cuDeviceGet(ctypes.byref(dev),0) or drv.cuDeviceGetAttribute(ctypes.byref(major),75,dev):
            return None
        return wheel_for(version.value,major.value)
    except (OSError, AttributeError):
        return None

def overlay(runtime, flavor):
    if flavor not in FLAVORS:
        return None
    return Path(runtime)/'voice-accelerators'/f'{sys.implementation.cache_tag}-torch{VERSION}-{flavor}'

def installed(runtime, flavor):
    p = overlay(runtime, flavor)
    return p if p and (p/'whale-ready').is_file() and (p/'torch/lib').is_dir() and (p/'torchaudio').is_dir() else None

def activate(runtime, flavor):
    p = installed(runtime, flavor)
    if p:
        sys.path.insert(0,str(p))
    return p

def prepare(runtime, flavor):
    if flavor != driver_flavor() or flavor not in FLAVORS:
        return False
    dest = overlay(runtime, flavor)
    if installed(runtime, flavor):
        return True
    dest.parent.mkdir(parents=True,exist_ok=True)
    index = 'https://download.pytorch.org/whl/'+flavor
    uv = Path(sys.executable).with_name('uv.exe')
    with tempfile.TemporaryDirectory(dir=dest.parent,prefix='.prepare-') as work:
        stage = Path(work)/'wheels'
        # CPU dependencies are already present, both wheels must match exactly.
        cmd = [str(uv),'--no-config','pip','install','--system-certs','--python',sys.executable,'--index-url',index] if uv.is_file() else [sys.executable,'-m','pip','--isolated','install','--index-url',index]
        env={k:v for k,v in os.environ.items() if not k.startswith(('PIP_','UV_'))}
        subprocess.run(cmd+['--target',str(stage),'--no-deps','--only-binary',':all:',
            f'torch=={VERSION}+{flavor}',f'torchaudio=={VERSION}+{flavor}'],env=env,check=True)
        # Validate loading DLLs and executing a kernel using the *staged wheels*
        # in a new process, before they are visible to any production worker.
        check="""import pathlib,sys
p=pathlib.Path(sys.argv[1]).resolve();sys.path.insert(0,str(p))
import torch,torchaudio
assert all(pathlib.Path(m.__file__).resolve().is_relative_to(p) and m.__version__==sys.argv[2] for m in (torch,torchaudio))
x=torch.ones((8,8),device='cuda');assert (x@x).sum().item()==512"""
        subprocess.run([sys.executable,'-I','-c',check,str(stage),VERSION+'+'+flavor],check=True)
        (stage/'whale-ready').write_text(json.dumps({'version':VERSION,'flavor':flavor}),encoding='ascii')
        try:
            stage.rename(dest)
        except OSError:
            if not installed(runtime, flavor):
                raise
    return True

if __name__=='__main__':
    try:
        ok=len(sys.argv)==2 and prepare(os.environ['FISH_RUNTIME'],sys.argv[1])
    except (OSError,subprocess.SubprocessError):
        ok=False
    sys.exit(0 if ok else 1)
