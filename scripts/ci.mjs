// CI uses explicit, reviewed local fixtures; never discover and execute live tests.
import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const env = { ...process.env, DS_VIDEO_ENGINE: '' };
const failures = [];
function run(command, args, timeout = 120000) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit', timeout });
  if (result.error || result.status !== 0) {
    failures.push(args.join(' '));
    console.error(result.error?.message || `Exit ${result.status}, signal ${result.signal || 'none'}`);
  }
}

const offline = [
  'autonomous-service', 'autonomy', 'comment-identity', 'comment-queue',
  'comment-replies', 'creator-fallback', 'desk-story', 'desktop-setup', 'direct-login',
  'general-extensions', 'general-workspace', 'gift-rules', 'live-context',
  'model-providers', 'model-settings', 'official-cli', 'pixel-skill-tools', 'pixel-song',
  'reply-contexts', 'reply-style', 'resources', 'room-account', 'room-comment-api',
  'room-direct', 'room-native-intake', 'room-session', 'room-stream-observer',
  'shared-browser', 'shift', 'studio-agent', 'studio-images', 'studio-management',
  'studio-references', 'studio-workspace-mentions', 'video-agent', 'video-lrc-lock',
  'video-audio-analysis', 'video-tools',
  'video-management', 'voice-device', 'watch-request-budget', 'watch-window',
  'work-comment-watch',
];
const browser = ['background-browser', 'creator-public-upload', 'room-gift', 'general-workspace-ui'];
const manual = [
  'live', 'studio-access-mode',
  'studio-followups', 'studio-native-interactions', 'studio-production',
  'studio-trace', 'video-ui',
];

if (process.argv[2] === 'check') {
  // Existing JS project has no ESLint/tsconfig. Check owned sources without
  // imposing a new style policy; esbuild checks the JSX/TS dependency graph.
  async function walk(dir) {
    const files = [];
    for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!['assets', 'vendor', 'bundle', '__pycache__'].includes(entry.name)) files.push(...await walk(path));
      } else if (/\.(mjs|cjs|js)$/.test(entry.name)) files.push(path);
    }
    return files;
  }
  const files = ['server.mjs', ...await walk('src'), ...await walk('scripts'), ...await walk('tests'), ...await walk('public')];
  for (const file of files.sort()) run(process.execPath, ['--check', file]);
  await build({ absWorkingDir: root, entryPoints: ['server.mjs'], bundle: true, packages: 'external',
    platform: 'node', format: 'esm', target: 'node22', write: false, logLevel: 'warning' });
  run(process.env.PYTHON || 'python', ['-c',
    'import ast,pathlib; paths=sorted(pathlib.Path("scripts").rglob("*.py"))+sorted(pathlib.Path("tests").rglob("*.py")); [ast.parse(p.read_text(encoding="utf-8"), filename=str(p)) for p in paths]; print(f"Python syntax: {len(paths)} files")']);
  console.log(`Checked ${files.length} JavaScript files and the server import graph.`);
} else if (process.argv[2] === 'test') {
  const { chromium } = await import('playwright-core');
  // An explicit path may be supplied locally. CI installs the browser revision
  // bundled with the exact playwright-core version in package-lock.json.
  env.CHROME_PATH ||= chromium.executablePath();
  // Child fixtures that launch "node" must use the same interpreter.
  const pathKey = Object.keys(env).find(key => key.toLowerCase() === 'path') || 'PATH';
  env[pathKey] = dirname(process.execPath) + (process.platform === 'win32' ? ';' : ':') + (env[pathKey] || '');
  for (const name of [...offline, ...browser]) run(process.execPath, [`tests/${name}.mjs`]);
  for (const name of ['voice-install', 'voice-cuda']) run(process.env.PYTHON || 'python', [`tests/${name}.py`]);
  console.log(`\nRan ${offline.length + browser.length} Node fixture files and 2 Python checks.`);
  console.log(`Not run (installed DSH/media engine or real service required): ${manual.join(', ')}`);
  console.log('SDK-dependent cases within mixed suites are reported as skipped, not verified.');
} else {
  throw new Error('Usage: node scripts/ci.mjs check|test');
}
if (failures.length) {
  console.error(`\nFailed checks:\n${failures.join('\n')}`);
  process.exitCode = 1;
}
