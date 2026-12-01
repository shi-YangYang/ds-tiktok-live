import {copyFile,mkdir,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

// The complete, relocatable MSVC distribution, not the minimal embeddable zip:
// the latter lacks venv, ensurepip and parts needed to install native wheels.
const release='20261124',version='3.11.18';
const archiveName='cpython-'+version+'+'+release+'-x86_64-pc-windows-msvc-install_only.tar.gz';
// Immutable asset digest published by astral-sh/python-build-standalone.
const digest='3e4a35e3c238e5090d36bf95c041d9052bc82d6e298cb912ba7f70f6c66cf81a';
export async function stagePython({root,service,cache,fetchFile,run}){
  const archive=join(cache,archiveName),dst=join(service,'python');
  const url='https://github.com/astral-sh/python-build-standalone/releases/download/'+release+'/'+encodeURIComponent(archiveName);
  await fetchFile(archive,url,'sha256',digest);
  await rm(dst,{force:true,recursive:true});await mkdir(dst,{recursive:true});
  // Drop debugging symbols only; retain import libraries, extension modules,
  // both venv launchers, bootstrapping wheels and upstream license notices.
  run('tar',['-xf',archive,'--exclude','*.pdb','--strip-components','1','-C',dst]);
  for(const file of ['python.exe','python311.dll','DLLs/_ssl.pyd','Lib/venv/scripts/nt/python.exe',
    'Lib/venv/__init__.py','Lib/ensurepip/__init__.py','Lib/encodings/__init__.py','include/Python.h',
    'libs/python311.lib','LICENSE.txt']){
    if(!(await stat(join(dst,file))).isFile())throw Error('Incomplete Python distribution: '+file);
  }
  if(!(await readdir(join(dst,'Lib','ensurepip','_bundled'))).some(n=>/^pip-.+\.whl$/.test(n)))throw Error('Missing private Python pip bootstrap wheel');
  const exe=await readFile(join(dst,'python.exe')),pe=exe.readUInt32LE(0x3c);
  if(exe.toString('ascii',0,2)!=='MZ'||exe.readUInt32LE(pe)!==0x4550||exe.readUInt16LE(pe+4)!==0x8664)throw Error('Private Python is not a Windows x64 executable');
  await copyFile(join(root,'packaging','windows','LICENSES-python-build-standalone.txt'),join(dst,'THIRD-PARTY-NOTICES.txt'));
  await writeFile(join(dst,'runtime-id.txt'),digest+'\n');
  console.log('Bundled CPython '+version+' (Windows x64, venv + ensurepip).');
}
