import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tauri from '@tauri-apps/cli';

// Use the CLI in this process: Cargo runs the native shell, and only that shell
// owns the service. No browser dev server, prebuilt Windows resources or fixed port.
const root = fileURLToPath(new URL('../', import.meta.url));
process.env.FISH_DESKTOP_DEV_NODE = process.execPath;
process.env.FISH_DESKTOP_DEV_SERVICE = root;
for (const name of ['FISH_RUNTIME', 'FISH_ACTOR_DIR']) {
  if (process.env[name]) process.env[name] = resolve(process.env[name]);
}
const cargoBin = join(process.env.CARGO_HOME || join(homedir(), '.cargo'), 'bin');
process.env.PATH = [process.env.PATH, cargoBin].filter(Boolean).join(delimiter);
process.chdir(root);

await tauri.run(['dev', '--no-dev-server', '--exit-on-panic', '--config', JSON.stringify({
  identifier: 'studio.whalewave.live.dev',
  bundle: { resources: [] },
})], 'npm run dev');
