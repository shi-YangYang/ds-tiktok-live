"""Keep verified publisher files separate from the stage's currently selected render."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen
import os, sys, tempfile

REPO='yanzwzz/dsh-whale-girl-pet'
REV='53e9ab8e2c779f4c0feb902cfa940c098c83d228'
ASSETS={
    'work':('认真工作','127fffa3844d91b3887bb85e1aebc26e5a888ba933e752132565ff9a8eccfefa'),
    'look':('工作被打扰','633de6fa2cece59e15e40edd45206437f428d3e55f59b4aaa84e51530a8ec46d'),
    'laugh':('点击回应 - 开心跃动','4af84ce457f0f8dc12ce1bc7d1bcbb4737ad954bebffba37f0f0c0ccc1312b2b'),
}
ROOT=Path(__file__).resolve().parents[1]
def link_to(link,target):
    if link.is_symlink() and os.readlink(link)==target:return
    with tempfile.TemporaryDirectory(dir=link.parent) as temp:
        f=Path(temp)/'link';f.symlink_to(target);os.replace(f,link)
def originals(root=ROOT):
    desk=root/'.runtime/work-whale';src=desk/'original';src.mkdir(parents=True,exist_ok=True)
    def install(item):
        key,(name,want)=item;file=key+'.webm';out=src/file
        if out.is_file() and sha256(out.read_bytes()).hexdigest()==want:return
        old=desk/file
        data=old.read_bytes() if old.is_file() and not old.is_symlink() else b''
        if sha256(data).hexdigest()!=want:
            asset=quote('assets/thumb/'+name+'.webm')
            for url in [f'https://raw.githubusercontent.com/{REPO}/{REV}/{asset}',f'https://cdn.jsdelivr.net/gh/{REPO}@{REV}/{asset}']:
                try:
                    with urlopen(Request(url,headers={'User-Agent':'WhaleDesk-local-actor'}),timeout=18) as r:data=r.read(2*1024*1024)
                    if sha256(data).hexdigest()!=want:raise ValueError('SHA-256 mismatch')
                    break
                except (OSError,ValueError) as exc:error=exc
            else:raise RuntimeError(f'{name}: {error}')
        with tempfile.NamedTemporaryFile(dir=src,delete=False) as temp:temp.write(data)
        os.replace(temp.name,out)
    with ThreadPoolExecutor(3) as pool:list(pool.map(install,ASSETS.items()))
    return desk
def publish(desk,version):
    if not all((desk/version/(k+'.webm')).is_file() for k in ASSETS):raise RuntimeError('角色素材未齐')
    # After the initial migration the entire trio switches in one rename.
    link_to(desk/'current',version)
    for k in ASSETS:link_to(desk/(k+'.webm'),'current/'+k+'.webm')
if __name__=='__main__':
    try:
        desk=originals();cur=desk/'current'
        if not cur.is_dir():publish(desk,'original')
        else:publish(desk,os.readlink(cur))
    except Exception as exc:sys.exit(str(exc))
    print('工位鲸鱼娘 · yanzwzz · 三份原始素材已校验')
