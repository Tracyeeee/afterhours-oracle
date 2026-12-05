import { mkdirSync, copyFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = path.join(root, '.wrangler/pages-build');
const output = path.join(root, '.wrangler/pages-output');
execFileSync(process.execPath, [path.join(root, 'node_modules/wrangler/bin/wrangler.js'),
  'deploy', '--dry-run', '--minify', '--outdir', bundle], { cwd: root, stdio: 'inherit' });
mkdirSync(output, { recursive: true });
for (const file of readdirSync(path.join(root, '../dist'), { withFileTypes: true })) {
  if (!file.isFile() || !/\.(html|js|css|webp)$/.test(file.name)) throw new Error('Unexpected public asset');
  copyFileSync(path.join(root, '../dist', file.name), path.join(output, file.name));
}
copyFileSync(path.join(bundle, 'worker.js'), path.join(output, '_worker.js'));
console.log(`Pages bundle ready: ${output}`);
