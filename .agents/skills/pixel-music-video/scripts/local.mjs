import {lstat, realpath, mkdir} from 'node:fs/promises';
import {join, extname} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const exec = promisify(execFile);
function parts(path) {
  if (typeof path !== 'string' || !path || /[\\:\x00-\x1f<>|"?*]/u.test(path)) throw Error('请输入工程相对路径，以 / 分隔。');
  const items = path.split('/');
  if (items.some(s => !s || s.startsWith('.') || /[. ]$/.test(s) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(s))) throw Error('不接受绝对路径、隐藏目录或上级目录。');
  return items;
}
async function locate(segments, file) {
  let dest = await realpath('.');
  for (const [i,s] of segments.entries()) {
    dest = join(dest, s);
    const st = await lstat(dest);
    if (st.isSymbolicLink() || (file && i === segments.length-1 ? !st.isFile() || st.nlink !== 1 : !st.isDirectory())) throw Error('不读取链接或特殊文件。');
  }
  return dest;
}
export const inputFile = path => locate(parts(path), true);
// Only create a fresh leaf. Never overwrite frames from a previous inspection.
export async function newDirectory(path) {
  const name = parts(path); const leaf = name.pop();
  const dest = join(await locate(name, false),leaf);
  await mkdir(dest,{mode:0o700}); return dest;
}
export function binary(which) {
  if (!['ffmpeg','ffprobe'].includes(which)) throw Error('未知的媒体程序。');
  return process.env['DS_LIVE_'+which.toUpperCase()] || which;
}
export function mediaArgs(path) {
  const demux = ({'.mp4':'mov','.m4a':'mov','.mov':'mov','.wav':'wav','.mp3':'mp3','.webm':'matroska','.mkv':'matroska','.flac':'flac','.ogg':'ogg','.png':'image2','.jpg':'image2','.jpeg':'image2','.webp':'image2'})[extname(path).toLowerCase()];
  if (!demux) throw Error('不支持的媒体文件；不处理 URL、播放列表或外部引用。');
  return ['-protocol_whitelist','file','-f',demux,...(demux==='mov'?['-enable_drefs','0']:demux==='image2'?['-pattern_type','none']:[]),'-i',path];
}
export async function runBinary(which,args) {
  try { return (await exec(binary(which),args,{windowsHide:true,encoding:'utf8',maxBuffer:4*1024*1024})).stdout; }
  catch (e) { throw Error(e.code==='ENOENT' ? '找不到 '+which+'；请准备媒体工具链。' : which+'：'+(e.stderr?.trim() || e.message).slice(-600)); }
}
