"""Offline command-capture checks for the base voice installer, never pip/download."""
from contextlib import ExitStack
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))


def installer_module(runtime):
    spec=importlib.util.spec_from_file_location('voice_installer_fixture',ROOT/'scripts/setup_gentle.py')
    module=importlib.util.module_from_spec(spec)
    # Importing the installer initializes only this disposable runtime.
    with patch.dict(os.environ,{'FISH_RUNTIME':str(runtime)}):spec.loader.exec_module(module)
    return module


def command_case(platform,desktop=False,fresh=False):
    with tempfile.TemporaryDirectory(prefix='ds-live-voice-install-') as folder:
        scratch=Path(folder);runtime=scratch/'runtime';module=installer_module(runtime)
        env=runtime/('feiyu-desktop-env' if desktop else 'feiyu-env')
        win=platform=='win32';bin_dir=env/('Scripts' if win else 'bin');bin_dir.mkdir(parents=True)
        py=bin_dir/('python.exe' if win else 'python');uv=bin_dir/('uv.exe' if win else 'uv')
        if not fresh:py.write_text('existing app-owned Python');uv.write_text('existing uv')
        # Existing optional GPU files are not part of base installation or repair.
        overlay=runtime/'voice-accelerators'/'existing';overlay.mkdir(parents=True)
        marker=overlay/'keep';marker.write_text('previous user-requested GPU cache')
        home=scratch/'service'/'python';home.mkdir(parents=True)
        (home/'python.exe').write_text('bundled Python fixture')
        (home/'bin').mkdir();(home/'bin/python3').write_text('bundled Mac Python fixture')
        (home/'runtime-id.txt').write_text('a'*64)
        if desktop and not fresh:
            (env/'.whale-python.json').write_text(json.dumps({'home':str(home.resolve()),'revision':'a'*64}))
        commands=[]
        def capture(command,**kwargs):
            commands.append(command)
            assert 'gentle_cuda.py' not in ' '.join(map(str,command))
            return SimpleNamespace(returncode=0)
        fake_os=SimpleNamespace(name='nt' if win else 'posix',environ={**os.environ,
            'UV_TORCH_BACKEND':'auto','FISH_PYPI':'https://fixture.invalid/simple'},replace=os.replace)
        with ExitStack() as stack:
            for name,value in {'PYENV':env,'ROOT':scratch/'service' if desktop else ROOT,
                               'DESKTOP':desktop,'os':fake_os,'sys':SimpleNamespace(executable=str(home/('python.exe' if win else 'bin/python3')))}.items():
                stack.enter_context(patch.object(module,name,value))
            stack.enter_context(patch.object(module.subprocess,'run',capture))
            module.dependencies()
        installs=[c for c in commands if len(c)>2 and c[1:3]==['pip','install']]
        assert len(installs)==1,commands
        install=installs[0]
        assert install[install.index('--torch-backend')+1]=='cpu',install
        assert install[install.index('--python')+1]==str(py),install
        assert install[install.index('--default-index')+1]=='https://fixture.invalid/simple',install
        assert 'auto' not in install,'Inherited auto backend must not override explicit CPU'
        assert marker.read_text()=='previous user-requested GPU cache'
        print(f'PASS: {platform} {"desktop" if desktop else "source"} {"fresh" if fresh else "repair"}: base install explicitly selects CPU; no accelerator command; existing GPU cache preserved.')


def requirements():
    text=(ROOT/'scripts/gentle-requirements.txt').read_text()
    for name in ('torch','torchaudio'):
        assert f'{name}==2.8.0+cpu; sys_platform != "darwin"' in text
        assert f'{name}==2.8.0; sys_platform == "darwin"' in text
    assert 'onnxruntime==1.22.1' in text and 'onnxruntime-gpu' not in text
    assert not any(line.lower().startswith(('nvidia-','triton','tensorrt')) for line in text.splitlines())
    print('PASS: Windows base pins CPU torch/torchaudio; macOS keeps its native MPS-capable version; no direct NVIDIA/GPU ONNX requirement.')


if __name__=='__main__':
    command_case('win32')
    command_case('win32',desktop=True,fresh=True)
    command_case('win32',desktop=True)
    command_case('darwin')
    command_case('darwin',desktop=True,fresh=True)
    command_case('darwin',desktop=True)
    requirements()
