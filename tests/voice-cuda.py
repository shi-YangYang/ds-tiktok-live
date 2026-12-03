"""Local HTTP + filesystem checks for optional pinned wheel transport and staging."""
from contextlib import contextmanager
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import gentle_cuda as cuda

@contextmanager
def source(bodies):
    requests=[]
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            payload=bodies[self.path]
            header=self.headers.get('Range')
            offset=int(header[6:-1]) if header else 0
            requests.append((self.path,header))
            self.send_response(206 if header else 200)
            if header: self.send_header('Content-Range',f'bytes {offset}-{len(payload)-1}/{len(payload)}')
            self.send_header('Content-Length',str(len(payload)-offset));self.end_headers();self.wfile.write(payload[offset:])
        def log_message(self,*args): pass
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    try: yield f'http://127.0.0.1:{server.server_port}',requests
    finally: server.shutdown();thread.join();server.server_close()

def fails(fn,message):
    try: fn()
    except cuda.ResourceError as e: assert message in str(e),e
    else: raise AssertionError('expected: '+message)

def test_http_download():
    a,b=b'a'*1123456,b'b'*62571
    with tempfile.TemporaryDirectory() as tmp,source({'/a':a,'/b':b,'/bad':b'wrong'}) as (host,requests):
        p=Path(tmp);parts=[(p/(name+'.whl'),len(body),hashlib.sha256(body).hexdigest(),host+'/'+name) for name,body in [('a',a),('b',b)]]
        prefix=12345;parts[0][0].with_suffix('.part').write_bytes(a[:prefix])
        progress=[];record=lambda phase,received,total:progress.append((phase,received,total))
        result=cuda.fetch_wheels(parts,record)
        assert requests==[('/a',f'bytes={prefix}-'),('/b',None)],requests
        assert [file.read_bytes() for file in result]==[a,b]
        counts=[n for phase,n,total in progress if phase=='downloading' and total==len(a+b)]
        assert counts[0]==prefix and len(a) in counts and counts[-1]==len(a+b) and counts==sorted(counts),progress
        # Verified local cache has zero network requests. Neither a cache-only
        # install nor a checksum mismatch can turn partial files into an overlay.
        def never(*args,**kw): raise AssertionError('offline path attempted network')
        assert cuda.fetch_wheels(parts,record,online=False,opener=never)==result
        result[0].unlink()
        fails(lambda:cuda.fetch_wheels(parts,record,online=False,opener=never),'缓存不完整')
        wrong=[(p/'bad.whl',5,hashlib.sha256(b'right').hexdigest(),host+'/bad')]
        fails(lambda:cuda.fetch_wheels(wrong,record),'SHA-256')
        assert not wrong[0][0].exists() and not wrong[0][0].with_suffix('.part').exists()
        print(f'PASS: loopback resumed at {prefix}, transferred {len(a+b)-prefix}, progress {counts[0]} → {len(a)} → {counts[-1]} / {len(a+b)} B; offline cache and SHA rejection.')

def test_isolated_overlay():
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp);f='cu128';dest=cuda.overlay(root,f)
        (dest/'torch/lib').mkdir(parents=True);(dest/'torchaudio').mkdir()
        (dest/'whale-ready').write_text('old marker')
        cpu=root/'feiyu-desktop-env';cpu.mkdir();(cpu/'ref').write_text('unchanged')
        def run(command,**kwargs):
            if '--target' in command:
                assert '--no-index' in command and '--no-deps' in command
                Path(command[command.index('--target')+1]).mkdir()
            else: raise subprocess.CalledProcessError(1,command)
        phases=[]
        with patch.object(cuda.subprocess,'run',side_effect=run):
            fails(lambda:cuda.install(root,f,[],lambda phase,*_:phases.append(phase),1024),'GPU 运算验证失败')
        assert phases==['installing','verifying']
        assert (cpu/'ref').read_text()=='unchanged' and (dest/'whale-ready').read_text()=='old marker'
        assert not list(dest.parent.glob('.prepare-*'))
        print('PASS: staged GPU verification failure preserves CPU and previously installed files.')

if __name__=='__main__': test_http_download();test_isolated_overlay()
