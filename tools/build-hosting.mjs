import { copyFile, lstat, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
// Keep an explicit allowlist. The repository and the Firebase CLI cache
// contain files that must never be served, even on a preview channel.
const files = [
  'index.html', 'sw.js', 'manifest.json', 'tape.svg',
  'icon.png', 'icon-192.png', 'icon-maskable.png', 'icon-apple.png',
  'style.css', 'metrics.css', 'app.js', 'ui.js', 'audio.js', 'capture.js', 'local.js',
  'online.js', 'friends.js', 'login.js', 'install.js', 'manage.js', 'metrics.js',
  'firebase-config.js', 'cloud.js', 'game.js', 'proof.js', 'vault.js',
];

export async function buildHosting(cache = join(root, '.firebase')) {
  await mkdir(cache, { recursive: true });
  if (!(await lstat(cache)).isDirectory()) throw Error('Invalid Firebase build directory');
  const output = join(cache, 'public');
  await rm(output, { recursive: true, force: true });
  await mkdir(output);
  for (const file of files) {
    const source = join(root, file);
    if (!(await lstat(source)).isFile()) throw Error('Expected regular file: ' + file);
    await copyFile(source, join(output, file));
  }
  return output;
}

if (process.argv[1] === import.meta.filename) {
  await buildHosting();
  console.log(files.length + ' Dateien für Firebase Hosting in .firebase/public vorbereitet.');
}
