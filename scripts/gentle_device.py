"""Select inference devices without changing the C3 model files or generation recipe."""
from contextlib import contextmanager
import threading

class DeviceFailure(RuntimeError):
    """An accelerator failed; the owner may retry once with a clean CPU process."""

def select(torch, platform, force_cpu):
    if force_cpu:
        return 'cpu'
    if platform == 'darwin' and torch.backends.mps.is_available():
        return 'mps'
    return 'cuda' if torch.cuda.is_available() else 'cpu'

def probe(torch, device):
    if device == 'cpu':
        return
    try:
        x = torch.ones((8, 8), dtype=torch.float32, device=device)
        if (x @ x).sum().item() != 512:
            raise RuntimeError('device probe result')
    except (RuntimeError, TypeError, NotImplementedError) as exc:
        raise DeviceFailure('GPU 运算探测失败') from exc

class HostVocoder:
    """The publisher's HiFT F0 predictor explicitly requires float64, unavailable on MPS."""
    def __init__(self, hift):
        self.hift = hift

    def inference(self, *, speech_feat, finalize):
        return self.hift.inference(speech_feat=speech_feat.cpu(), finalize=finalize)

def place(torch, core, device):
    if device == 'mps':
        dev = torch.device('mps')
        core.llm.to(dev)
        core.flow.to(dev)
        core.device = dev
        # Sampling returns one Python integer. Run the original routine on host
        # rather than synchronizing Metal once per scalar in its top-p loop.
        sample = core.llm.sampling
        core.llm.sampling = lambda scores, *a, **kw: sample(scores.cpu(), *a, **kw)
        core.hift = HostVocoder(core.hift)
    hift = core.hift.hift if device == 'mps' else core.hift
    actual = [next(module.parameters()).device.type for module in (core.llm, core.flow, hift)]
    expected = [device, device, 'cpu' if device == 'mps' else device]
    if actual != expected:
        if device == 'cpu':
            raise RuntimeError('语音引擎的实际计算设备不匹配')
        raise DeviceFailure('GPU 设备未生效')
    return ('CosyVoice3 · '+{'mps':'Apple GPU (MPS) + CPU HiFT','cuda':'NVIDIA GPU (CUDA)','cpu':'CPU'}[device]+' FP32')

def is_device_failure(exc):
    if isinstance(exc, DeviceFailure):
        return True
    msg = str(exc).lower()
    return isinstance(exc, (RuntimeError, TypeError, MemoryError, NotImplementedError, OSError)) and any(
        k in msg for k in ('mps','metal','cuda','cublas','cudnn','cufft','gpu driver','out of memory',
                           'not compiled with','no kernel image','device-side assert','same device'))

@contextmanager
def capture_inference_errors():
    # Non-streaming C3 joins its token thread before consuming the tokens. Keep
    # the actual failure instead of mistaking partial tokens for a valid reply.
    failures = []
    previous = threading.excepthook
    def capture(args):
        if args.thread.name.endswith('(llm_job)'):
            failures.append(args.exc_value)
        else:
            previous(args)
    threading.excepthook = capture
    try:
        yield
    finally:
        threading.excepthook = previous
        if failures:
            raise failures[0]
