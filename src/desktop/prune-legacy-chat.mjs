import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

// Receipt for the single chat model downloaded by the old Windows installer.
// This migration never searches for models or touches the separate voice pack.
const receipt = {
  bytes: 1117320736n,
  sha256: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e'
};

async function directories(dir) {
  const lineage = [];
  for (let p = dir; ; p = dirname(p)) {
    lineage.unshift(p);
    if (p === dirname(p)) break;
  }
  const ids = [];
  for (const p of lineage) {
    const meta = await lstat(p, { bigint: true }); // junctions and symlinks are not directories here
    if (!meta.isDirectory() || meta.isSymbolicLink()) return null;
    ids.push(meta.dev + ':' + meta.ino);
  }
  return ids.join('/');
}

export async function pruneLegacyChat(runtime) {
  const path = join(resolve(runtime), 'models', 'qwen.gguf'), parent = dirname(path);
  let fd;
  try {
    const lineage = await directories(parent);
    if (!lineage) return false;
    const original = await lstat(path, { bigint: true });
    if (!original.isFile() || original.nlink !== 1n || original.size !== receipt.bytes) return false;
    const sameFile = stat => stat.isFile() && stat.nlink === 1n && stat.dev === original.dev &&
      stat.ino === original.ino && stat.size === original.size && stat.mtimeNs === original.mtimeNs &&
      stat.ctimeNs === original.ctimeNs;
    fd = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    if (!sameFile(await fd.stat({ bigint: true }))) return false;
    const hash = createHash('sha256');
    for await (const chunk of fd.createReadStream({ autoClose: false })) hash.update(chunk);
    if (hash.digest('hex') !== receipt.sha256 || lineage !== await directories(parent) ||
        !sameFile(await lstat(path, { bigint: true }))) return false;
    await unlink(path);
    return true;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) return false;
    throw error;
  } finally {
    await fd?.close();
  }
}
