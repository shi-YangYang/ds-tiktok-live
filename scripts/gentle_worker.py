"""Local worker for the publisher's exact C3 checkpoint and N10 zero-shot recipe."""
from pathlib import Path
import contextlib, hashlib, json, logging, os, re, sys, time, traceback
from gentle_cuda import activate, driver_flavor
from gentle_device import DeviceFailure, capture_inference_errors, is_device_failure, place, probe, select
ROOT=Path(__file__).resolve().parents[1];RUNTIME=Path(os.environ.get('FISH_RUNTIME') or ROOT/'.runtime');PACK=RUNTIME/'feiyu-gentle';SRC=RUNTIME/'feiyu-engine'/'CosyVoice'
OUT=RUNTIME/'gentle-audio';OUT.mkdir(exist_ok=True);wire=sys.stdout
device='cpu'
def event(obj):
 print('WHALE '+json.dumps(obj,ensure_ascii=False),file=wire,flush=True)
def sha(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  for c in iter(lambda:f.read(1<<22),b''):h.update(c)
 return h.hexdigest()
def main():
 global device
 os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',TOKENIZERS_PARALLELISM='false',OMP_NUM_THREADS='4',MPLCONFIGDIR=str(RUNTIME/'feiyu-engine'/'mpl'),NUMBA_CACHE_DIR=str(RUNTIME/'feiyu-engine'/'numba'))
 forced=os.environ.get('FISH_VOICE_DEVICE')=='cpu'
 if forced:os.environ['CUDA_VISIBLE_DEVICES']='-1'
 if sys.platform=='darwin':os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK','1')
 package=json.loads((PACK/'manifest.json').read_text(encoding='utf-8-sig'))
 g=package['styles']['gentle'];opts=package['inference']
 if g['candidate']!='C3' or g['llm_checkpoint']!=package['base_model_dir']+'/llm.pt' or g['reference_audio']!='references/gentle_N10.wav':raise ValueError('发行包没有匹配的 C3/N10 配方')
 ref=PACK/g['reference_audio'];model=PACK/package['base_model_dir']
 for path,expected in [(model/'llm.pt',g['llm_sha256']),(ref,g['reference_sha256'])]:
  if sha(path)!=expected:raise ValueError('声库 SHA-256 不匹配：'+path.name)
 sys.path.insert(0,str(SRC));sys.path.append(str(SRC/'third_party'/'Matcha-TTS'))
 flavor=None if forced else driver_flavor()
 overlay=activate(RUNTIME,flavor)
 if overlay:
  device='cuda';event({'event':'device','device':device})
 try:
  import torch, torchaudio
 except (OSError,ImportError) as exc:
  if overlay:raise DeviceFailure('CUDA 运行组件加载失败') from exc
  raise
 try:
  device=select(torch,sys.platform,forced)
 except (OSError,RuntimeError) as exc:
  if not forced:raise DeviceFailure('无法初始化 GPU 驱动') from exc
  raise
 if overlay and device!='cuda':raise DeviceFailure('CUDA 驱动未就绪')
 event({'event':'device','device':device})
 probe(torch,device)
 import numpy as np, soundfile as sf
 from cosyvoice.cli.cosyvoice import AutoModel
 from cosyvoice.utils.common import set_all_random_seed
 logging.getLogger().setLevel(logging.WARNING)
 torch.set_num_threads(int(os.environ.get('FISH_VOICE_THREADS','4')));torch.set_num_interop_threads(1)
 if opts['fp16'] is not False or opts['stream'] is not False or opts['speed']!=1.0:raise ValueError('温柔版发行配方不匹配')
 # Use the publisher’s loader and inference methods without patching any model layers.
 voice=AutoModel(model_dir=str(model),fp16=False,load_trt=False,load_vllm=False)
 backend=place(torch,voice.model,device)
 prompt=opts['prompt_prefix']+g['reference_text'];speaker='feiyu-gentle-C3-N10'
 with torch.inference_mode():
  set_all_random_seed(opts['seed'])
  normalized=voice.frontend.text_normalize(prompt,split=False,text_frontend=True)
  voice.add_zero_shot_spk(normalized,str(ref),speaker)
 from gentle_audio import clean_utterance
 meta={'engine':'FeiyuVoice-CosyVoice3','style':'gentle','candidate':'C3','reference':'gentle_N10.wav','referenceSha256':g['reference_sha256'],'checkpointSha256':g['llm_sha256'],'release':package['version'],'backend':backend,'device':device,'sampleRate':voice.sample_rate}
 event({'event':'ready','voice':meta,'gpuCapable':device!='cpu' or (sys.platform=='darwin' and torch.backends.mps.is_available())})
 for line in sys.stdin:
  req={}
  try:
   req=json.loads(line);i=req['id'];text=req['text']
   if not re.fullmatch(r'[a-f0-9-]{36}',i) or not isinstance(text,str) or not 0<len(text.strip())<=200:raise ValueError('invalid synthesis input')
   start=time.monotonic()
   with torch.inference_mode(),capture_inference_errors():
    set_all_random_seed(opts['seed'])
    chunks=[o['tts_speech'].detach().float().cpu().numpy().reshape(-1) for o in voice.inference_zero_shot(text,prompt,str(ref),zero_shot_spk_id=speaker,stream=False,speed=opts['speed'],text_frontend=True)]
   a=np.concatenate(chunks);peak=float(np.max(np.abs(a)));sr=int(voice.sample_rate)
   if not np.isfinite(a).all() or len(a)<2400 or peak<.0001:
    if device!='cpu':raise DeviceFailure('GPU 返回无效音频')
    raise ValueError('C3 返回了空的或无效的音频')
   a=clean_utterance(a,sr);peak=float(np.max(np.abs(a)))
   sf.write(OUT/(i+'.wav'),a*min(1.,.98/max(peak,1e-7)),sr,subtype='PCM_16')
   event({'event':'audio','id':i,'voice':meta,'peak':round(peak,4),'computeMs':round((time.monotonic()-start)*1000)})
  except Exception as e:
   event({'event':'error','id':req.get('id'),'code':'device' if device!='cpu' and is_device_failure(e) else 'synthesis','error':'C3 播音失败：'+type(e).__name__})
if __name__=='__main__':
 try:
  with contextlib.redirect_stdout(sys.stderr):main()
 except Exception as e:
  traceback.print_exc(file=sys.stderr);event({'event':'fatal','code':'device' if isinstance(e,DeviceFailure) or (device!='cpu' and is_device_failure(e)) else 'startup','error':type(e).__name__+': '+str(e)});sys.exit(1)
