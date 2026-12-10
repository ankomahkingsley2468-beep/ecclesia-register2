import { buildSync } from 'esbuild';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const windowsDir = path.join(rootDir, 'windows');
const appDistDir = path.join(windowsDir, 'app-dist');
const backendDistDir = path.join(windowsDir, 'backend-dist');

console.log('1/3 Building React frontend bundle with Vite...');
execSync('npm run build', { cwd: rootDir, stdio: 'inherit' });

console.log('2/3 Syncing dist/ -> windows/app-dist/...');
fs.rmSync(appDistDir, { recursive: true, force: true });
fs.cpSync(path.join(rootDir, 'dist'), appDistDir, { recursive: true });

console.log('3/3 Bundling embedded Express backend -> windows/backend-dist/desktop-backend.cjs...');
fs.rmSync(backendDistDir, { recursive: true, force: true });
fs.mkdirSync(backendDistDir, { recursive: true });

buildSync({
  entryPoints: [path.join(windowsDir, 'desktop-backend.ts')],
  outfile: path.join(backendDistDir, 'desktop-backend.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron', 'node:sqlite'],
  logLevel: 'info',
});

// Copy database/schema.sql and src/assets into backend-dist so the standalone packaged app has all runtime resources
fs.mkdirSync(path.join(backendDistDir, 'database'), { recursive: true });
fs.copyFileSync(
  path.join(rootDir, 'database', 'schema.sql'),
  path.join(backendDistDir, 'database', 'schema.sql')
);

const srcAssetsDir = path.join(rootDir, 'src', 'assets');
if (fs.existsSync(srcAssetsDir)) {
  fs.cpSync(srcAssetsDir, path.join(backendDistDir, 'src', 'assets'), { recursive: true });
}

console.log('Windows application bundle prepared cleanly.');
