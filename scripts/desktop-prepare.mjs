// Stage a platform-specific service from a clean npm install. Never copy
// the developer's node_modules, .runtime, profiles, caches or downloaded models.
import {mkdir,readFile,writeFile,copyFile,cp,rm,stat,mkdtemp,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {stagePython} from './desktop-python.mjs';
import {buildSettings} from './build-settings.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)), cache=join(root,'.runtime','desktop-cache');
const mac=process.argv.includes('--mac'),platform=mac?'darwin':'win32',arch=mac?'arm64':'x64';
const service=join(root,'src-tauri','resources',mac?'service-macos':'service');
const exists=async p=>(await stat(p).catch(()=>null))?.isFile();
const hash=async(p,alg='sha256',encoding='hex')=>{const h=createHash(alg);for await(const c of createReadStream(p))h.update(c);return h.digest(encoding);};
const run=(exe,args,opts={})=>execFileSync(exe,args,{stdio:'inherit',...opts});
const fetchFile=async(p,url,algo,expect,encoding='hex')=>{
  if(await exists(p)&&await hash(p,algo,encoding)===expect)return;
  const tmp=p+'.part';run(process.platform==='win32'?'curl.exe':'curl',['--fail','--location','--retry','2','--connect-timeout','15','-o',tmp,url]);
  if(await hash(tmp,algo,encoding)!==expect){await rm(tmp,{force:true});throw Error('Checksum mismatch: '+url);}
  await rename(tmp,p);
};
await mkdir(cache,{recursive:true});await mkdir(service,{recursive:true});
await buildSettings({noticeFile:join(service,'LICENSE-Settings.txt')});
const ver='22.23.5',zip='node-v'+ver+(mac?'-darwin-arm64':'-win-x64'),suffix=mac?'.tar.gz':'.zip',archive=join(cache,zip+suffix);
await fetchFile(archive,'https://nodejs.org/dist/v'+ver+'/'+zip+suffix,'sha256',mac?'e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d':'4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3');
const node=mac?'bin/node':'node.exe';
if(!mac&&process.platform==='linux')run('unzip',['-o','-q',archive,zip+'/'+node,zip+'/LICENSE','-d',cache]);
else run('tar',['-xf',archive,'-C',cache,zip+'/'+node,zip+'/LICENSE']);
await copyFile(join(cache,zip,node),join(service,mac?'node':'node.exe'));
await copyFile(join(cache,zip,'LICENSE'),join(service,'LICENSE-Node.txt'));
await stagePython({root,service,cache,fetchFile,run,mac});
const lockPath=join(root,'package-lock.json');
const stamp=(await hash(lockPath)).slice(0,16);
const libcache=join(cache,'service-npm-'+(mac?'darwin-arm64-':'')+stamp);
if(!await exists(join(libcache,'READY'))){
  const staging=await mkdtemp(join(cache,'npm-'));
  await Promise.all(['package.json','package-lock.json'].map(n=>copyFile(join(root,n),join(staging,n))));
  if(!process.env.npm_execpath)throw Error('Run with npm run desktop:prepare');
  run(process.execPath,[process.env.npm_execpath,'ci','--omit=dev','--omit=optional','--ignore-scripts','--no-audit','--no-fund','--no-bin-links','--os='+platform,'--cpu='+arch],{cwd:staging});
  await writeFile(join(staging,'READY'),stamp);await rename(staging,libcache);
}
await rm(join(service,'node_modules'),{force:true,recursive:true});await cp(join(libcache,'node_modules'),join(service,'node_modules'),{recursive:true});
for(const n of ['server.mjs','package.json','LICENSE'])await copyFile(join(root,n),join(service,n));
// Release assets only: do not ship editable components, development fixtures or unused branding.
const pages=['stage.html','stage.js','art.js','avatar.js','work-whale.js','studio.html',
  'settings/bundle/app.js','settings/bundle/app.css','assets/studio.webp','assets/feiyu-mark.png',
  ...['seat.png','joy.png','CREDITS.txt','LICENSE.txt'].map(name=>'assets/work-whale/'+name)];
await rm(join(service,'public'),{recursive:true,force:true});
for(const name of pages){
  const dest=join(service,'public',name);
  await mkdir(dirname(dest),{recursive:true});await copyFile(join(root,'public',name),dest);
}
await rm(join(service,'src'),{recursive:true,force:true});await cp(join(root,'src'),join(service,'src'),{recursive:true});
// Ship only the maintained pixel-MV Skill, not workspace or user-installed Skills.
const bundledSkill=join(service,'.agents','skills','pixel-music-video');
await rm(bundledSkill,{recursive:true,force:true});
await cp(join(root,'.agents','skills','pixel-music-video'),bundledSkill,{recursive:true});
await rm(join(service,'scripts'),{recursive:true,force:true});
await mkdir(join(service,'scripts'),{recursive:true});
for(const n of ['setup_gentle.py','gentle-requirements.txt','gentle-sources.json','gentle_assets.py','gentle_audio.py','gentle_device.py','gentle_cuda.py','gentle_worker.py','skin-sources.json']){
  await copyFile(join(root,'scripts',n),join(service,'scripts',n));
}
const release='53e9ab8e2c779f4c0feb902cfa940c098c83d228', assets={
  work:['认真工作','127fffa3844d91b3887bb85e1aebc26e5a888ba933e752132565ff9a8eccfefa','fd8ba2592db1001d0d7fca8cc6e659ea1629d055b9be4a3bd18c7cce5b5938b4'],
  look:['工作被打扰','633de6fa2cece59e15e40edd45206437f428d3e55f59b4aaa84e51530a8ec46d','295c1817cf65332c4c7788d80c73a71a8bf9b948fcf3b1195100d26a814cdf17'],
  laugh:['点击回应 - 开心跃动','4af84ce457f0f8dc12ce1bc7d1bcbb4737ad954bebffba37f0f0c0ccc1312b2b','b804f8c61478b20a84ef2e9c0fdc34305fd5f5dd496603c84f85eff5fdb21858']};
const hdDir=join(root,'.runtime','work-whale','anime-v3-1080-cleanrim-v2');
const hd=(await Promise.all(Object.entries(assets).map(async([n,[,,digest]])=>await exists(join(hdDir,n+'.webm'))&&await hash(join(hdDir,n+'.webm'))===digest))).every(Boolean);
const actor=join(service,'actor');await mkdir(actor,{recursive:true});
for(const [n,[title,digest]] of Object.entries(assets)){
  const dest=join(actor,n+'.webm');
  if(hd)await copyFile(join(hdDir,n+'.webm'),dest);
  else await fetchFile(dest,'https://raw.githubusercontent.com/yanzwzz/dsh-whale-girl-pet/'+release+'/assets/thumb/'+encodeURIComponent(title)+'.webm','sha256',digest);
}
await writeFile(join(actor,'CREDITS.txt'),'工位鲸鱼娘 / dsh-whale-girl-pet contributors (yanzwzz)\r\nhttps://github.com/yanzwzz/dsh-whale-girl-pet/tree/'+release+'\r\nThree animation excerpts; '+(hd?'locally upscaled to 1080px and cleaned.':'original 360px.')+' Stage posing and compositing have been adapted. See LICENSE.txt. No voice / LLM weights or optional Cubism runtime are redistributed here.\r\n');
await copyFile(join(root,'packaging/windows/LICENSE-actor.txt'),join(actor,'LICENSE.txt'));
// Incremental staging may still contain the old shell-based installer.
await rm(join(service,'install-models.cmd'),{force:true});
console.log((mac?'macOS arm64':'Windows x64')+' service ready: pinned Node '+ver+', cloud replies, private voice runtime, '+(hd?'1080':'360')+'px actor.');
