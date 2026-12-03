"""Optional, user-requested Windows CUDA resource. No Internet access in status/activate/install-only."""
import ctypes
from contextlib import contextmanager
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

VERSION = '2.8.0'
FLAVORS = ('cu126', 'cu128')
# Published filenames and SHA-256 fragments: https://download.pytorch.org/whl/{flavor}/{package}/
# Lengths are the Content-Range totals of those exact immutable wheels (not an estimate).
WHEELS = {
    ('cu126','cp311'): ((2915474854,'cfb2c640a8955fbd8686c056802f53a512b610c098960d6dad5800cbc16c02b6'),(4242362,'48e19338f6fd24588cd5608b21087d00b80e30ddf054d9ce83f792a4b0025d7f')),
    ('cu126','cp312'): ((2915418348,'f6c79eac0018f9d131479ee1b7a68edb030619a316bfbc69275043aa4f338e4c'),(4237058,'4098eadd03a8d283b229677d1e02114fcf6a8bc331941a08232499e43ae8a497')),
    ('cu128','cp311'): ((3461420395,'34c55443aafd31046a7963b63d30bc3b628ee4a704f826796c865fdfd05bb596'),(4678509,'7a1eb6154e05b8056b34c7a41495e09d57f79eb0180eb4e7f3bb2a61845ca8ea')),
    ('cu128','cp312'): ((3461384651,'0ad925202387f4e7314302a1b4f8860fa824357f9b1466d7992bf276370ebcff'),(4673203,'cce3a60cd9a97f7360c8f95504ac349311fb7d6b9b826135936764f4de5f782d')),
}

def wheel_for(version, major):
    if version < 12000 or major < 5 or (major >= 10 and version < 12080):
        return None
    return 'cu128' if version >= 12080 and major >= 7 else 'cu126'

def driver_flavor():
    if sys.platform != 'win32' or os.environ.get('FISH_VOICE_DEVICE') == 'cpu' or os.environ.get('CUDA_VISIBLE_DEVICES') in ('','-1'):
        return None
    try:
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
    if not p: return None
    try:
        marker = json.loads((p/'whale-ready').read_text(encoding='ascii'))
        if marker == {'version':VERSION,'flavor':flavor} and (p/'torch/lib').is_dir() and (p/'torchaudio/__init__.py').is_file():
            return p
    except (OSError, ValueError):
        pass
    return None

def activate(runtime, flavor):
    p = installed(runtime, flavor)
    if p:
        sys.path.insert(0,str(p))
    return p

class ResourceError(Exception): pass

def wheels(runtime, flavor):
    abi = f'cp{sys.version_info.major}{sys.version_info.minor}'
    result = []
    for pkg, (size, sha) in zip(('torch','torchaudio'), WHEELS.get((flavor,abi), ())):
        name = f'{pkg}-{VERSION}+{flavor}-{abi}-{abi}-win_amd64.whl'
        dest = Path(runtime)/'voice-accelerators'/'downloads'/name
        result.append((dest, size, sha, 'https://download-r2.pytorch.org/whl/'+flavor+'/'+quote(name)))
    return result

def length(path):
    try: return path.stat().st_size if path.is_file() else 0
    except OSError: return 0

def amounts(items):
    return (sum(size if length(dst)==size else min(size,length(dst.with_suffix('.part'))) for dst,size,_,_ in items),
            sum(size for _,size,_,_ in items))

def status(runtime):
    flavor=driver_flavor()
    entries=wheels(runtime,flavor)
    ready=bool(installed(runtime,flavor))
    if not ready and flavor:
        # Existing source / older installations can already ship CUDA PyTorch.
        try: ready=importlib.metadata.version('torch') in [VERSION+'+'+f for f in FLAVORS if f==flavor or flavor=='cu128']
        except importlib.metadata.PackageNotFoundError: pass
    cached=bool(entries) and all(length(dst)==size for dst,size,_,_ in entries)
    received,total=amounts(entries)
    return dict(flavor=flavor if entries else None,installed=ready,downloaded=cached,received=received,total=total or None)

def checksum(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(4<<20),b''): h.update(block)
    return h.hexdigest()

def fetch_wheels(items, notify, online=True, opener=urlopen):
    """Final wheel names are published only after a complete SHA-256 check."""
    last=0.
    def progress(force=False):
        nonlocal last
        now=time.monotonic()
        if now-last>=.2 or force:
            got,total=amounts(items);notify('downloading',got,total);last=now
    for dst,size,sha,url in items:
        dst.parent.mkdir(exist_ok=True,parents=True)
        if length(dst)==size and checksum(dst)==sha:
            continue
        if dst.exists(): dst.unlink()
        part=dst.with_suffix('.part'); offset=length(part)
        if offset>size:
            part.unlink();offset=0
        if offset<size:
            if not online: raise ResourceError('下载缓存不完整，请点重新下载。')
            headers={'Accept-Encoding':'identity','User-Agent':'ds-live CUDA installer'}
            if offset: headers['Range']=f'bytes={offset}-'
            progress(True)
            with opener(Request(url,headers=headers), timeout=45) as response:
                if response.status==206:
                    if response.headers.get('Content-Range','').lower()!=f'bytes {offset}-{size-1}/{size}':
                        raise ResourceError('下载源返回的文件区间不匹配。')
                elif response.status==200:
                    offset=0
                else: raise ResourceError('下载源未返回组件文件。')
                n=response.headers.get('Content-Length')
                if n is not None and int(n)!=size-offset: raise ResourceError('下载源返回的组件大小不匹配。')
                with part.open('ab' if offset else 'wb') as out:
                    while block:=response.read(1<<20):
                        if len(block)>size-offset: raise ResourceError('下载大小超过发行文件大小。')
                        out.write(block);offset+=len(block);progress()
                if offset!=size: raise ResourceError('组件下载中断，重试会续传。')
        if checksum(part)!=sha:
            part.unlink();raise ResourceError('组件 SHA-256 校验失败，请重新下载。')
        part.replace(dst)
        if online: progress(True)
    return [entry[0] for entry in items]

@contextmanager
def exclusive(path):
    # The OS releases this lock even if the desktop terminates the helper. Two
    # app / source processes sharing a data directory must not append one part.
    import msvcrt
    with path.open('a+b') as fd:
        if fd.tell()==0: fd.write(b'0');fd.flush()
        fd.seek(0)
        try: msvcrt.locking(fd.fileno(),msvcrt.LK_NBLCK,1)
        except OSError: raise ResourceError('已有一个 NVIDIA 组件任务在运行。')
        try: yield
        finally: fd.seek(0);msvcrt.locking(fd.fileno(),msvcrt.LK_UNLCK,1)

def install(runtime,flavor,files,notify,total):
    dest=overlay(runtime,flavor)
    with tempfile.TemporaryDirectory(dir=dest.parent,prefix='.prepare-') as work:
        stage=Path(work)/'wheels'
        notify('installing',total,total)
        # No resolver/index/network, and no DLL ever written into the CPU env.
        uv=Path(sys.executable).with_name('uv.exe')
        cmd=([str(uv),'--no-config','--offline','--no-cache','pip','install','--python',sys.executable]
             if uv.is_file() else [sys.executable,'-m','pip','--isolated','install','--no-cache-dir'])
        cmd+=['--no-index','--no-deps','--target',str(stage)]
        common={k:v for k,v in os.environ.items() if not k.startswith(('PIP_','UV_'))}
        try: subprocess.run(cmd+[str(f) for f in files],env=common,check=True,stdout=sys.stderr)
        except subprocess.CalledProcessError: raise ResourceError('NVIDIA 组件安装失败，请确认磁盘空间后重试。')
        notify('verifying',total,total)
        check="""import pathlib,sys
p=pathlib.Path(sys.argv[1]).resolve();sys.path.insert(0,str(p))
import torch,torchaudio
assert all(pathlib.Path(m.__file__).resolve().is_relative_to(p) and m.__version__==sys.argv[2] for m in (torch,torchaudio))
x=torch.ones((8,8),device='cuda');assert (x@x).sum().item()==512"""
        try: subprocess.run([sys.executable,'-I','-c',check,str(stage),VERSION+'+'+flavor],env=common,check=True,stdout=sys.stderr)
        except subprocess.CalledProcessError: raise ResourceError('GPU 运算验证失败，请检查 NVIDIA 驱动；CPU 仍可用。')
        (stage/'whale-ready').write_text(json.dumps({'version':VERSION,'flavor':flavor}),encoding='ascii')
        # If a previous marker / package is broken, move only our own broken
        # directory, never overwrite an installed overlay that is in use.
        if installed(runtime,flavor): return
        old=Path(work)/'old'
        if dest.exists(): dest.rename(old)
        try: stage.rename(dest)
        except OSError:
            if old.exists() and not dest.exists(): old.rename(dest)
            raise

def prepare(runtime, flavor, mode, notify):
    if flavor not in FLAVORS or flavor!=driver_flavor(): raise ResourceError('未检测到兼容的 NVIDIA 驱动。')
    items=wheels(runtime,flavor)
    if not items: raise ResourceError('当前 Python 版本没有匹配的 NVIDIA 组件。')
    root=overlay(runtime,flavor).parent;root.mkdir(parents=True,exist_ok=True)
    with exclusive(root/'resource.lock'):
        # A forced app exit can leave an incomplete multi-GB extraction. Only
        # remove our staging dirs while holding the OS-wide writer lock.
        for abandoned in root.glob('.prepare-*'):
            if abandoned.is_dir() and not abandoned.is_symlink():
                shutil.rmtree(abandoned,ignore_errors=True)
        if installed(runtime,flavor): return 'ready'
        files=fetch_wheels(items,notify,online=mode!='install-only')
        if mode=='download-only': return 'downloaded'
        _,total=amounts(items);install(runtime,flavor,files,notify,total)
        for f in files: f.unlink(missing_ok=True)
    return 'ready'

def emit(record): print(json.dumps(record,ensure_ascii=True),flush=True)

if __name__=='__main__':
    try:
        runtime=os.environ['FISH_RUNTIME']
        if sys.argv[1:]==['status']: emit(status(runtime))
        elif len(sys.argv)==3 and sys.argv[1] in ('prepare','download-only','install-only'):
            phase=prepare(runtime,sys.argv[2],sys.argv[1],lambda p,r,t:emit(dict(phase=p,received=r,total=t)))
            emit(dict(result=phase))
        else: sys.exit(2)
    except Exception as exc:
        detail = str(exc) if isinstance(exc,ResourceError) else (
            '下载源返回 HTTP '+str(exc.code)+'，请稍后重试。' if isinstance(exc,HTTPError) else
            '连接下载源失败，已保留下载进度。' if isinstance(exc,(URLError,TimeoutError,ConnectionError)) else
            '组件处理失败，请检查网络、数据目录权限和磁盘空间。')
        emit(dict(error=detail));sys.exit(1)
