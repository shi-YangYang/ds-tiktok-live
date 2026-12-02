import { mkdir, stat, rename, rm } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const dir = join(process.env.FISH_RUNTIME || fileURLToPath(new URL('../.runtime/', import.meta.url)), 'models');
const dest = join(dir,'qwen.gguf'), part = dest + '.part';
const sha = '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e';
const name = 'qwen2.5-1.5b-instruct-q4_k_m.gguf';
const urls = [`https://modelscope.cn/models/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/master/${name}`, `https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/${name}`];
async function valid(path) {
  if ((await stat(path).catch(() => ({}))).size !== 1117320736) return false;
  const h = createHash('sha256'); for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest('hex') === sha;
}
await mkdir(dir, { recursive:true });
if (!await valid(dest)) {
  for (const url of urls) {
    try {
      execFileSync(process.platform==='win32'?'curl.exe':'/usr/bin/curl', ['-fL', '--connect-timeout','12', '--speed-limit','4096','--speed-time','90','--retry','1','-o',part,url], { stdio:'inherit' });
      if (await valid(part)) { await rename(part,dest); break; }
    } catch {} finally { await rm(part, {force:true}); }
  }
  if (!await valid(dest)) throw Error('模型下载未完成，重新运行 npm run setup 即可。');
}
console.log('本机回复模型文件已校验：' + dest);
