import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join,basename,delimiter} from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream,existsSync} from 'node:fs';
import {readFile,mkdir,copyFile,writeFile} from 'node:fs/promises';
const root=fileURLToPath(new URL('../',import.meta.url));
if(process.argv.includes('--all')){
  for(const args of [['--mac'],[]])execFileSync(process.execPath,[fileURLToPath(import.meta.url),...args],{cwd:root,stdio:'inherit'});
}else{
  const mac=process.argv.includes('--mac'),target=mac?'aarch64-apple-darwin':'x86_64-pc-windows-msvc';
  if(mac&&(process.platform!=='darwin'||process.arch!=='arm64'))throw Error('Apple 芯片版请在 Apple 芯片 Mac 上构建。');
  const localTools=join(root,'.runtime','win-tools','bin');
  const env={...process.env,PATH:(existsSync(localTools)?localTools+delimiter:'')+process.env.PATH};
  if(!mac&&process.platform!=='win32'){
    env.XWIN_ARCH=env.XWIN_ARCH||'x86_64';
    const sdk=join(root,'.runtime','win-tools','sdk');
    if(!env.XWIN_CACHE_DIR&&existsSync(sdk))env.XWIN_CACHE_DIR=sdk;
  }
  execFileSync(process.execPath,[join(root,'scripts/desktop-prepare.mjs'),...(mac?['--mac']:[])],{cwd:root,stdio:'inherit',env});
  const cli=join(root,'node_modules','@tauri-apps','cli','tauri.js');
  const runner=mac||process.platform==='win32'?[]:['--runner','cargo-xwin'];
  execFileSync(process.execPath,[cli,'build','--target',target,...runner,'--bundles',mac?'dmg':'nsis'],{cwd:root,stdio:'inherit',env});
  const {productName,version}=JSON.parse(await readFile(join(root,'src-tauri','tauri.conf.json'),'utf8'));
  const file=mac?`${productName}_${version}_aarch64.dmg`:`${productName}_${version}_x64-setup.exe`;
  const folder=join(root,'src-tauri','target',target,'release','bundle',mac?'dmg':'nsis');
  const out=join(root,'dist',`${productName}-${version}-${mac?'macos-arm64.dmg':'windows-x64-setup.exe'}`);
  await mkdir(join(root,'dist'),{recursive:true});await copyFile(join(folder,file),out);
  const digest=createHash('sha256');for await(const c of createReadStream(out))digest.update(c);
  const checksum=digest.digest('hex')+'  '+basename(out)+'\n';
  await writeFile(out+'.sha256',checksum);
  const manifest=join(root,'dist','SHA256SUMS.txt'),prior=await readFile(manifest,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e;});
  await writeFile(manifest,prior.split('\n').filter(line=>line&&!line.endsWith('  '+basename(out))).concat(checksum.trim()).sort().join('\n')+'\n');
  console.log(out);
}
