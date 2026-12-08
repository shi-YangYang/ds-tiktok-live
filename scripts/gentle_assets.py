"""Install only the gentle C3 portion of FeiyuVoice. Verify publisher hashes before use."""
import concurrent.futures, hashlib, json, os, shutil, time
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import quote
ROOT=Path(__file__).resolve().parents[1]
DEST=Path(os.environ.get('FISH_RUNTIME') or ROOT/'.runtime')/'feiyu-gentle'
REV='f37e9d1dda26e8b45b4e9f1b4c347c0a07b797e2'
REPO='Esmerubphire/FeiyuVoice-CosyVoice3'
URLS=['https://modelscope.cn/models/'+REPO+'/resolve/master/','https://hf-mirror.com/'+REPO+'/resolve/'+REV+'/','https://huggingface.co/'+REPO+'/resolve/'+REV+'/']
def digest(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  for k in iter(lambda:f.read(1<<22),b''):h.update(k)
 return h.hexdigest()
def main():
 manifest=json.loads((ROOT/'scripts/gentle-sources.json').read_text(encoding='utf-8')); jobs=[]; files={}; dest=DEST; dest.mkdir(parents=True,exist_ok=True)
 chunk=32<<20
 for name,info in manifest.items():
  size=info['bytes'];path=dest/name;path.parent.mkdir(parents=True,exist_ok=True)
  if path.is_file() and path.stat().st_size==size and digest(path)==info['sha256']:continue
  parts=dest/'.parts'/name;parts.mkdir(parents=True,exist_ok=True);files[name]=(path,parts,size)
  for i,start in enumerate(range(0,size,chunk)):
   n=min(chunk,size-start);piece=parts/str(i)
   if not piece.exists() or piece.stat().st_size!=n:jobs.append((name,i,start,n,size,piece))
 def fetch(j):
  name,i,start,n,size,piece=j
  for attempt in range(6):
   base=URLS[[0,0,1,0,2,0][attempt]]
   if i%2 and base==URLS[0]:base=base.replace('://modelscope.cn','://www.modelscope.cn')
   temp=piece.with_suffix('.tmp')
   current=temp.stat().st_size if temp.exists() else 0
   if current==n:temp.replace(piece);return
   if current>n:temp.unlink();current=0
   url=base+quote(name)+'?part='+str(i)+'&offset='+str(current)+'&origin=whalewave'
   try:
    headers={'User-Agent':'WhaleDesk asset installer','Accept-Encoding':'identity'}
    need_range=n!=size or current>0
    if need_range:headers['Range']=f'bytes={start+current}-{start+n-1}'
    with urlopen(Request(url,headers=headers),timeout=70) as r:
     if need_range and (r.status!=206 or r.headers.get('Content-Range','').lower()!=f'bytes {start+current}-{start+n-1}/{size}'):raise ValueError('invalid range')
     with temp.open('ab' if current else 'wb') as f:shutil.copyfileobj(r,f,1<<18)
    if temp.stat().st_size!=n:raise IOError('truncated segment')
    temp.replace(piece);return
   except Exception as e:
    if attempt==5:raise RuntimeError(f'{name} part {i}: {e}')
    time.sleep(1+attempt)
 with concurrent.futures.ThreadPoolExecutor(max_workers=min(24,int(os.environ.get("FISH_FETCH_JOBS","10")))) as pool:
  for i,future in enumerate(concurrent.futures.as_completed([pool.submit(fetch,j) for j in jobs]),1):
   future.result()
   if i%25==0:print(f'Gentle C3: {i}/{len(jobs)} chunks',flush=True)
 for name,(path,parts,size) in files.items():
  tmp=path.with_suffix(path.suffix+'.part')
  with tmp.open('wb') as out:
   for i in range((size+chunk-1)//chunk):
    with (parts/str(i)).open('rb') as f:shutil.copyfileobj(f,out,1<<20)
  if digest(tmp)!=manifest[name]['sha256']:
   tmp.unlink();shutil.rmtree(parts);raise ValueError('SHA256 mismatch: '+name+'; rerun setup:voice to refetch this file')
  tmp.replace(path);shutil.rmtree(parts)
 print('Gentle C3: publisher weights + N10 verified.',flush=True)
if __name__=='__main__':main()
