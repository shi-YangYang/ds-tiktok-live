"""Install only the public character, usage notes and Cubism runtime to this machine."""
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen
from concurrent.futures import ThreadPoolExecutor
import hashlib, json, base64
root=Path(__file__).resolve().parents[1]
dest=root/'.runtime'/'skin'
manifest=json.loads((root/'scripts'/'skin-sources.json').read_text())
repo='Alps-Link/deepseek-whale-Desktop-pet';rev='ab170927c3ec66310c52240b301928fdb111af06'
prefix='live2d_viewer/forms/small/'
def get(url):
    req=Request(url,headers={'User-Agent':'ds-tiktok-live-asset-installer'})
    with urlopen(req,timeout=25) as r:return r.read()
def gitsha(b):return hashlib.sha1(('blob %d\0'%len(b)).encode()+b).hexdigest()
def install(item):
    path,sha=item;out=dest/path.removeprefix(prefix)
    if out.is_file() and gitsha(out.read_bytes())==sha:return
    urls=['https://gcore.jsdelivr.net/gh/'+repo+'@'+rev+'/'+quote(path),'https://testingcf.jsdelivr.net/gh/'+repo+'@'+rev+'/'+quote(path),'https://api.github.com/repos/'+repo+'/git/blobs/'+sha]
    error=''
    for url in urls:
        try:
            b=get(url)
            if 'api.github' in url:b=base64.b64decode(json.loads(b)['content'])
            if gitsha(b)!=sha:raise ValueError('asset checksum mismatch')
            out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(b);return
        except Exception as e:error=str(e)
    raise RuntimeError(path+': '+error)
dest.mkdir(parents=True,exist_ok=True)
with ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(install,manifest.items()))
core=dest/'live2dcubismcore.min.js';sig='25ae938cb4fe282ce189b357bcc97e603d1e1f7ec78bf04150d401c23cdc792f'
if not core.is_file() or hashlib.sha256(core.read_bytes()).hexdigest()!=sig:
    b=get('https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js')
    if hashlib.sha256(b).hexdigest()!=sig:raise ValueError('Cubism Core 版本已变更，请核对来源后更新。')
    core.write_bytes(b)
print('Live2D 大肥鱼娘 · 狐宫静 / 本机素材就绪')
