import {mkdir,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

// Complete, relocatable distributions, not the minimal Windows embeddable zip:
// the latter lacks venv, ensurepip and parts needed to install native wheels.
const release='20261124',version='3.11.18';
export async function stagePython({root,service,cache,fetchFile,run,mac=false}){
  const archiveName='cpython-'+version+'+'+release+(mac?'-aarch64-apple-darwin':'-x86_64-pc-windows-msvc')+'-install_only.tar.gz';
  // Immutable asset digests published by astral-sh/python-build-standalone.
  const digest=mac?'89ce773f5eb6f072ceea3a30d86258ecd5d02ea0f8e87fda0b940b9067aebf81':'3e4a35e3c238e5090d36bf95c041d9052bc82d6e298cb912ba7f70f6c66cf81a';
  const archive=join(cache,archiveName),dst=join(service,'python');
  const url='https://github.com/astral-sh/python-build-standalone/releases/download/'+release+'/'+encodeURIComponent(archiveName);
  await fetchFile(archive,url,'sha256',digest);
  await rm(dst,{force:true,recursive:true});await mkdir(dst,{recursive:true});
  // Drop debugging symbols only; retain import libraries, extension modules,
  // both venv launchers, bootstrapping wheels and upstream license notices.
  run('tar',['-xf',archive,'--exclude','*.pdb','--strip-components','1','-C',dst]);
  for(const file of mac?['bin/python3.11','lib/python3.11/venv/__init__.py','lib/python3.11/ensurepip/__init__.py','lib/python3.11/encodings/__init__.py','include/python3.11/Python.h','lib/python3.11/LICENSE.txt']:['python.exe','python311.dll','DLLs/_ssl.pyd','Lib/venv/scripts/nt/python.exe',
    'Lib/venv/__init__.py','Lib/ensurepip/__init__.py','Lib/encodings/__init__.py','include/Python.h',
    'libs/python311.lib','LICENSE.txt']){
    if(!(await stat(join(dst,file))).isFile())throw Error('Incomplete Python distribution: '+file);
  }
  if(!(await readdir(join(dst,mac?'lib/python3.11':'Lib','ensurepip','_bundled'))).some(n=>/^pip-.+\.whl$/.test(n)))throw Error('Missing private Python pip bootstrap wheel');
  const exe=await readFile(join(dst,mac?'bin/python3.11':'python.exe'));
  if(mac){if(exe.readUInt32LE(0)!==0xfeedfacf||exe.readUInt32LE(4)!==0x100000c)throw Error('Private Python is not a macOS arm64 executable');}
  else{const pe=exe.readUInt32LE(0x3c);if(exe.toString('ascii',0,2)!=='MZ'||exe.readUInt32LE(pe)!==0x4550||exe.readUInt16LE(pe+4)!==0x8664)throw Error('Private Python is not a Windows x64 executable');}
  const notices=await readFile(join(root,'packaging','windows','LICENSES-python-build-standalone.txt'),'utf8');
  await writeFile(join(dst,'THIRD-PARTY-NOTICES.txt'),mac?notices.replace('(Windows x64)','(macOS arm64)'):notices);
  await writeFile(join(dst,'runtime-id.txt'),digest+'\n');
  console.log('Bundled CPython '+version+' ('+(mac?'macOS arm64':'Windows x64')+', venv + ensurepip).');
}
