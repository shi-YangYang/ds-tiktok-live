// Package the existing portrait, unchanged, for conventional desktop icon canvases.
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const tmp=await mkdtemp(join(tmpdir(),'whale-icons-'));
try{
  const art=(await readFile(join(root,'packaging/brand/feiyu-master.png'))).toString('base64');
  // At the Dock's 128px canvas size this is a 103px tile. The 100px
  // transparent margin is intentional, not web padding baked into the art.
  const tile='M355 100H669C756 100 797 100 834 119C866 135 889 158 905 190C924 227 924 268 924 355V669C924 756 924 797 905 834C889 866 866 889 834 905C797 924 756 924 669 924H355C268 924 227 924 190 905C158 889 135 866 119 834C100 797 100 756 100 669V355C100 268 100 227 119 190C135 158 158 135 190 119C227 100 268 100 355 100Z';
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs><clipPath id="tile"><path d="${tile}"/></clipPath><filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="10"/></filter></defs>
  <path d="${tile}" transform="translate(0 10)" fill="#101923" opacity=".23" filter="url(#shadow)"/>
  <g clip-path="url(#tile)"><image x="100" y="100" width="824" height="824" xlink:href="data:image/png;base64,${art}"/><path d="${tile}" fill="none" stroke="#f6f2ff" stroke-opacity=".28" stroke-width="6"/></g>
  </svg>`;
  const input=join(tmp,'tile.svg'),out=join(tmp,'icons');
  await writeFile(input,svg);
  execFileSync(process.execPath,[join(root,'node_modules/@tauri-apps/cli/tauri.js'),'icon',input,'--output',out],{stdio:'inherit'});
  for(const name of ['icon.icns','icon.ico','icon.png'])await copyFile(join(out,name),join(root,'src-tauri/icons',name));
}finally{await rm(tmp,{recursive:true,force:true});}
