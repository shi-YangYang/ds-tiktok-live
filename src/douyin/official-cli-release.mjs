export const OFFICIAL_CLI_BASE='https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli';
export const OFFICIAL_CLI_GUIDE=OFFICIAL_CLI_BASE+'/douyin-open-cli-installation-guide.md';
export const VERSION_URL='https://open.douyin.com/api/douyin/v1/cli/version/';
export const archives={'darwin-arm64':'darwin-arm64.tar.gz','win32-x64':'windows-amd64.zip','win32-arm64':'windows-arm64.zip'};
export const validVersion=v=>typeof v==='string'&&v.length<=80&&/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(v);

async function metadata(url,fetchImpl,signal){
  const r=await fetchImpl(url,{signal,redirect:'error'});
  if(!r.ok||!r.body)throw Error('无法获取官方发行信息（HTTP '+r.status+'）。');
  let bytes=0,chunks=[];
  for await(const b of r.body){bytes+=b.length;if(bytes>65536)throw Error('官方发行信息超过大小限制。');chunks.push(b);}
  return Buffer.concat(chunks).toString('utf8');
}
export async function latestRelease(archive,fetchImpl,signal){
  const reply=JSON.parse(await metadata(VERSION_URL,fetchImpl,signal)),version=reply.data?.latest_version;
  if(reply.err_no!==0||!validVersion(version))throw Error('官方版本接口未返回有效版本。');
  const name='douyin-open-cli-'+version+'-'+archive;
  const sums=await metadata(OFFICIAL_CLI_BASE+'/SHA256SUMS-'+version,fetchImpl,signal);
  const entries=sums.split(/\r?\n/).map(s=>s.trim().split(/\s+/)).filter(row=>row[1]===name);
  if(entries.length!==1||entries[0].length!==2||!/^[0-9a-f]{64}$/i.test(entries[0][0]))throw Error('官方清单缺少唯一有效的安装包校验值。');
  return {version,name,sha256:entries[0][0].toLowerCase()};
}
