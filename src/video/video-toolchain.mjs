import {access,mkdir} from 'node:fs/promises';
import {join,dirname,delimiter} from 'node:path';
import {fileURLToPath} from 'node:url';
import {videoEnvironment,videoProcess} from './video-resource.mjs';
const base=join(dirname(fileURLToPath(import.meta.url)),'..','..');
export function videoToolEnvironment(home,paths,project,skills){
  const env=videoEnvironment(home,paths.bin),venv=join(project,'.venv');
  env.PATH=[join(venv,process.platform==='win32'?'Scripts':'bin'),join(project,'node_modules','.bin'),join(paths.root,'node_modules','.bin'),dirname(paths.ffmpeg),dirname(paths.ffprobe),env.PATH].join(delimiter);
  return {...env,DS_LIVE_NODE:paths.node,DS_LIVE_NPM_CLI:paths.npm,DS_LIVE_PNPM_CLI:paths.pnpm,
    DS_LIVE_FFMPEG:paths.ffmpeg,DS_LIVE_FFPROBE:paths.ffprobe,DS_LIVE_SKILLS_DIR:skills,
    DS_LIVE_PYTHON:join(venv,process.platform==='win32'?'Scripts/python.exe':'bin/python'),
    PIP_REQUIRE_VIRTUALENV:'true',PIP_DISABLE_PIP_VERSION_CHECK:'1'};
}
export async function prepareVideoPython(project,{runtime,env,signal}={}){
  const venv=join(project,'.venv'),python=join(venv,process.platform==='win32'?'Scripts/python.exe':'bin/python');
  try{await access(python);await videoProcess(python,['-I','-m','pip','--version'],{env,signal,processTree:true});return {python,venv,pip:[python,'-m','pip']};}catch(e){if(signal?.aborted||e.code==='VIDEO_PROCESS_CLEANUP')throw e;}
  const win=process.platform==='win32';
  const candidates=[process.env.FISH_PYTHON,join(base,'python',win?'python.exe':'bin/python3'),join(runtime,'feiyu-env',win?'Scripts/python.exe':'bin/python'),join(base,'.runtime/feiyu-env',win?'Scripts/python.exe':'bin/python'),...(win?['python']:['/opt/homebrew/bin/python3','/usr/local/bin/python3','/usr/bin/python3'])].filter(Boolean);
  let source;
  for(const file of candidates){try{await videoProcess(file,['-I','-c','import venv,ensurepip; print("ready")'],{env,signal,processTree:true,timeout:15000});source=file;break;}catch(e){if(signal?.aborted||e.code==='VIDEO_PROCESS_CLEANUP')throw e;}}
  if(!source)throw Error('未找到可创建独立环境的 Python；安装版应包含 Python，开发版请安装 Python 3.11+。');
  await mkdir(venv,{recursive:true,mode:0o700});await videoProcess(source,['-I','-m','venv',venv],{env,signal,processTree:true,timeout:0});
  await videoProcess(python,['-I','-m','pip','--version'],{env,signal,processTree:true});
  return {python,venv,pip:[python,'-m','pip']};
}
