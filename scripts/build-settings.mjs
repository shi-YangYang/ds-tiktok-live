import { build, context } from 'esbuild';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = 'public/settings/bundle/app';
const options = {
  absWorkingDir: root,
  entryPoints: ['public/settings/app.js'],
  outfile: `${bundle}.js`,
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.DSH_CLIENT_TITLE': '"ds-live"',
    'process.env.DSH_CLIENT_VERSION': 'undefined',
    'process.env.DSH_CLIENT_COMMIT_HASH': 'undefined',
    'process.env.DSH_CLIENT_GIT_DIRTY': 'undefined',
  },
  target: ['chrome105', 'safari16'],
  minify: true,
  metafile: true,
  legalComments: 'eof',
  logLevel: 'warning',
};

function checkOutput(result) {
  const files = Object.keys(result.metafile.outputs).map(path => path.replaceAll('\\', '/'));
  if (!['js', 'css'].every(ext => files.includes(`${bundle}.${ext}`))) {
    throw new Error('设置入口必须同时生成 app.js 和 app.css');
  }
}

// esbuild's preserved license comments are short. Ship the complete notices for
// packages whose source was bundled without shipping their source trees.
async function writeNotices(inputs, destination) {
  const packages = new Set(Object.keys(inputs).map(name =>
    name.replaceAll('\\', '/').match(/^(.*\bnode_modules\/(?:@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean));
  const notices = await Promise.all([...packages].sort().map(async name => {
    const dir = join(root, name);
    const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    const license = (await readdir(dir)).find(file => /^licen[cs]e(?:\.(?:md|txt))?$/i.test(file));
    let body = license && await readFile(join(dir, license), 'utf8');
    if (!body && manifest.name === 'is-mobile') {
      body = (await readFile(join(dir,'README.md'),'utf8')).match(/^## License\s*\n([\s\S]+)/m)?.[1]?.trim();
    }
    if (!body && manifest.name === '@ant-design/icons-svg') {
      // Both packages come from ant-design/ant-design-icons and share its root license.
      body = await readFile(join(root,'node_modules/@ant-design/icons/LICENSE'),'utf8');
    }
    if (!body) throw new Error(`设置组件缺少授权说明：${manifest.name}`);
    return `${manifest.name}@${manifest.version}\n\n${body}`;
  }));
  // beUI distributes editable components through its registry, not an npm runtime.
  notices.push('beUI · Animated Badge\n\n' + await readFile(join(root, 'public/settings/vendor/beui/LICENSE.txt'), 'utf8'));
  notices.push('DeepSeek Harness client UI · 0.2.3-alpha.3\n\n' + await readFile(join(root, 'public/settings/vendor/harness/LICENSE'), 'utf8'));
  await writeFile(destination, notices.join('\n\n--------------------\n\n'));
}

export async function buildSettings({ noticeFile } = {}) {
  const result = await build(options);
  checkOutput(result);
  if (noticeFile) await writeNotices(result.metafile.inputs, noticeFile);
}

export async function watchSettings(onUpdate = () => {}) {
  let settleFirst;
  const first = new Promise(resolve => { settleFirst = resolve; });
  const watcher = await context({ ...options, plugins: [{
    name: 'settings-ready',
    setup(builder) {
      builder.onEnd(result => {
        let error = result.errors.length ? new Error('设置页编译失败') : null;
        if (!error) { try { checkOutput(result); } catch (e) { error = e; } }
        if (settleFirst) { settleFirst(error); settleFirst = null; }
        else if (!error) onUpdate();
        if (error && !result.errors.length) return { errors: [{ text: error.message }] };
      });
    },
  }] });
  try {
    await watcher.watch();
    const error = await first;
    if (error) throw error;
    return watcher;
  } catch (error) {
    await watcher.dispose();
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv.includes('--watch')) {
    const watcher = await watchSettings(() => console.log('FISH_UI_UPDATED'));
    console.log('FISH_UI_READY');
    const stop = () => { void watcher.dispose(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } else {
    await buildSettings();
  }
}
