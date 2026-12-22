// How long ordinary file operations take in WSL on a Windows drive (under
// /mnt/c) and in the distribution's own file system: create, stat, read and
// delete a few thousand small files, the pattern of a build, `git status` or
// `npm install`.
//
//   node scripts/wsl-probe/file-ops.mjs [COUNT]
//
// Run it inside a WSL distribution. It works in a scratch folder in the
// Windows user's %TEMP% and one in $HOME, deletes both, and prints the time
// each phase took. COUNT defaults to 2000 files of 1 KiB.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

if (!process.env.WSL_DISTRO_NAME) {
  console.error('Run this inside a WSL distribution.');
  process.exit(2);
}
const count = Number(process.argv[2] ?? 2000);
const winTemp = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$env:TEMP'], { cwd: '/mnt/c', encoding: 'utf8' }).trim();
const tag = `wsl-file-ops-${process.pid}`;
const places = [
  ['Windows drive', path.join(execFileSync('wslpath', ['-u', winTemp], { encoding: 'utf8' }).trim(), tag)],
  ['Linux file system', path.join(os.homedir(), tag)],
];
const data = Buffer.alloc(1024, 'x');

const time = (fn) => {
  const t = process.hrtime.bigint();
  fn();
  return Number(process.hrtime.bigint() - t) / 1e6;
};

for (const [name, dir] of places) {
  fs.mkdirSync(dir);
  try {
    const names = Array.from({ length: count }, (_, i) => path.join(dir, `f${i}.txt`));
    const create = time(() => names.forEach((f) => fs.writeFileSync(f, data)));
    const stat = time(() => fs.readdirSync(dir).forEach((f) => fs.statSync(path.join(dir, f))));
    const read = time(() => names.forEach((f) => fs.readFileSync(f)));
    const remove = time(() => names.forEach((f) => fs.unlinkSync(f)));
    const fmt = (ms) => `${(ms / 1000).toFixed(2)} s`;
    console.log(`${name.padEnd(18)} ${count} files: create ${fmt(create)}, list+stat ${fmt(stat)}, read ${fmt(read)}, delete ${fmt(remove)}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
