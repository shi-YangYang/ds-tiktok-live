"""Bake alpha-preserving anime super-resolution once; no AI runs in the browser."""
from pathlib import Path
from hashlib import sha256
from urllib.request import Request, urlopen
from tempfile import TemporaryDirectory, NamedTemporaryFile
import json, os, shutil, subprocess, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
import torch
from torch import nn
from torch.nn import functional as F
from setup_work_whale import ASSETS, ROOT, originals, publish
VERSION='anime-v3-1080-cleanrim-v2'
WEIGHT='realesr-animevideov3.pth'
HASH='b8a8376811077954d82ca3fcf476f1ac3da3e8a68a4f4d71363008000a18b75d'
URL='https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/'+WEIGHT
def weights(root):
    p=root/'.runtime/whale-sr'/WEIGHT;p.parent.mkdir(exist_ok=True)
    if not p.is_file() or sha256(p.read_bytes()).hexdigest()!=HASH:
        with urlopen(Request(URL,headers={'User-Agent':'WhaleDesk'}),timeout=40) as r:data=r.read(4*1024*1024)
        if sha256(data).hexdigest()!=HASH:raise ValueError('动画超分权重 SHA-256 不符')
        with NamedTemporaryFile(dir=p.parent,delete=False) as f:f.write(data)
        os.replace(f.name,p)
    return p
def ffmpeg(root):
    package=root/'.runtime/codec'
    def binary():return next((str(x) for x in (package/'imageio_ffmpeg/binaries').glob('ffmpeg-*') if os.access(x,os.X_OK)),None)
    val=os.environ.get('FFMPEG') or binary() or shutil.which('ffmpeg')
    if val:return val
    subprocess.run([sys.executable,'-m','pip','install','--no-deps','--only-binary=:all:','--target',str(package),'imageio-ffmpeg==0.6.0'],check=True)
    val=binary()
    if not val:raise RuntimeError('请用 FFMPEG 指向支持 libvpx-vp9 的 ffmpeg')
    return val
def load_model(root):
    # Architecture prescribed for the official animevideov3 release; weights-only loading.
    layers=[]
    for i in range(17):layers.extend([nn.Conv2d(3 if i==0 else 64,64,3,padding=1),nn.PReLU(64)])
    layers.append(nn.Conv2d(64,48,3,padding=1));m=nn.Sequential(*layers).eval()
    state=torch.load(weights(root),weights_only=True,map_location='cpu')['params']
    m.load_state_dict({k.removeprefix('body.'):v for k,v in state.items()})
    gpu=torch.backends.mps.is_available();device=torch.device('mps' if gpu else 'cpu');dtype=torch.float16 if gpu else torch.float32
    return m.to(device=device,dtype=dtype,memory_format=torch.channels_last),device,dtype
yy,xx=np.ogrid[:360,:360]
interior=((xx-184)/61)**2+((yy-167)/49)**2<1
above_lid=(xx>65)&(xx<149)&(yy>185)&(yy<219)
def trim(color,alpha):
    rgb=np.asarray(color.convert('RGB'))
    a=np.asarray(alpha)
    # A visible chroma halo sits outside an ink line. Only reach that outer
    # band; a white headband inside the line is valid opaque paint.
    ys,xs=np.where(a>16)
    if not len(ys):color.putalpha(alpha);return color
    y=slice(max(0,ys.min()-8),min(len(a),ys.max()+9));x=slice(max(0,xs.min()-8),min(a.shape[1],xs.max()+9))
    cov=a[y,x];art=rgb[y,x]
    # mark the actual outside of the character, not semi-transparent facial detail.
    exterior=~nd.binary_fill_holes(cov>=110)
    outside=nd.maximum_filter(exterior.astype('uint8'),size=7,mode='nearest')>0
    edge=outside & (cov>0)
    yy,xx=np.where(edge)
    if not len(yy):color.putalpha(alpha);return color
    # Seek the nearest dark *opaque* line on the inside. Channel-wise target is
    # only used to neutralise a thin spill, never to sharpen a painted area.
    luma=art.astype('float32') @ np.array([.299,.587,.114],dtype='float32')
    dark=nd.minimum_filter(np.where(cov>=215,luma,255),size=13,mode='nearest')
    v=cov[yy,xx].astype('float32')/255; lum=luma[yy,xx]; inner=dark[yy,xx]
    spill=np.clip((lum-inner-14)/50,0,1)*np.clip((77-inner)/36,0,1)
    # Fully opaque light trim (the frill and fin undersides) remains paint.
    spill*=np.clip((248-cov[yy,xx].astype('float32'))/27,0,1)
    # Close to a bright opaque material without dark outline: leave it alone.
    f=np.clip((v-.25)/.75,0,1);f=f*f*(3-2*f)
    src=np.array(a);out=np.array(rgb);at=src[y,x]
    at[yy,xx]=np.rint(255*((1-spill)*v+spill*f*.14)).astype('uint8')
    scale=np.minimum(1,(inner+12)/np.maximum(lum,1))*spill + (1-spill)
    out[y,x][yy,xx]=np.rint(art[yy,xx]*scale[:,None]).astype('uint8')
    image=Image.fromarray(out);image.putalpha(Image.fromarray(src));return image

def detail(rgba,model,desk_pose):
    net,device,dtype=model
    rgb=rgba[:,:,:3];src=rgba[:,:,3]
    if not (np.any(src<8) and np.any(src>220)):raise ValueError('输入必须带透明通道')
    a=np.clip((src.astype(np.float32)-7)*1.18,0,255)
    if desk_pose:
        c=rgb.astype(np.int16)
        spill=above_lid & (c[:,:,1]>c[:,:,0]+10) & (c[:,:,2]<c[:,:,1]+13)
        a[interior & (src>16)]=255;a[spill]=0
    mask=Image.fromarray(a.astype('uint8'))
    # Drop isolated matte flecks, not small details within solid art.
    med=np.asarray(mask.filter(ImageFilter.MedianFilter(3)))
    a=np.where((a<130)&(med<10),0,a).astype('uint8')
    # A stable neutral fringe avoids training the upsampler on black rectangles.
    t=np.minimum(a.astype(np.float32)[:,:,None]/145,1)
    clean=np.rint(t*rgb+(1-t)*np.array([43,53,78],np.float32)).astype(np.uint8)
    tensor=torch.from_numpy(clean).permute(2,0,1)[None].to(device=device,dtype=dtype,memory_format=torch.channels_last)/255
    with torch.inference_mode():
        out=F.pixel_shuffle(net(tensor),4)+F.interpolate(tensor,scale_factor=4,mode='nearest')
        out=out.clamp_(0,1).mul_(255).round_().to(torch.uint8)[0].permute(1,2,0).cpu().numpy()
    # RGB linework and matte coverage are separate; avoid a second outline.
    color=Image.fromarray(out).resize((1080,1080),Image.Resampling.LANCZOS)
    coverage=Image.fromarray(a).resize((1080,1080),Image.Resampling.BICUBIC)
    return trim(color,coverage)
def build(src,out,exe,model):
    dec=subprocess.Popen([exe,'-hide_banner','-loglevel','error','-nostdin','-c:v','libvpx-vp9','-i',str(src),'-an','-f','rawvideo','-pix_fmt','rgba','pipe:1'],stdout=subprocess.PIPE)
    enc=subprocess.Popen([exe,'-hide_banner','-loglevel','error','-nostdin','-y','-f','rawvideo','-pixel_format','rgba','-video_size','1080x1080','-framerate','24','-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuva420p','-c:v','libvpx-vp9','-crf','18','-b:v','0','-auto-alt-ref','0','-row-mt','1','-cpu-used','5','-threads','4','-g','48','-colorspace','bt709','-color_primaries','bt709','-color_trc','iec61966-2-1',str(out)],stdin=subprocess.PIPE)
    count=0
    try:
        while raw:=dec.stdout.read(360*360*4):
            if len(raw)!=360*360*4:raise IOError('原动画遇到短帧')
            hi=detail(np.frombuffer(raw,np.uint8).reshape(360,360,4),model,src.stem!='laugh')
            enc.stdin.write(hi.tobytes());count+=1
        enc.stdin.close();dec.stdout.close()
        if dec.wait() or enc.wait() or count!=241:raise RuntimeError(f'{src.name}: 帧序异常 ({count})')
    finally:
        for p in (dec,enc):
            if p.poll() is None:p.kill();p.wait()
    return count
def cached(folder):
    try:
        info=json.loads((folder/'manifest.json').read_text())
        return info['version']==VERSION and all(info['files'][k]['sha256']==sha256((folder/(k+'.webm')).read_bytes()).hexdigest() for k in ASSETS)
    except (OSError,KeyError,ValueError):return False
def main(root=ROOT,activate=True):
    desk=originals(root);target=desk/VERSION
    if not cached(target):
        model=load_model(root);exe=ffmpeg(root)
        with TemporaryDirectory(dir=desk) as temp:
            work=Path(temp)/VERSION;work.mkdir();files={}
            for name in ASSETS:
                out=work/(name+'.webm');frames=build(desk/'original'/out.name,out,exe,model)
                files[name]={'frames':frames,'sha256':sha256(out.read_bytes()).hexdigest()}
                print(f'{name}: {frames} 帧 · 1080×1080',flush=True)
            (work/'manifest.json').write_text(json.dumps({'version':VERSION,'files':files},indent=2)+'\n')
            if target.exists():
                for p in work.iterdir():os.replace(p,target/p.name)
            else:work.rename(target)
    if activate:publish(desk,VERSION)
    print('工位鲸鱼娘 · 三段 1080 动画'+('已启用' if activate else '已生成'),flush=True)
if __name__=='__main__':main()
