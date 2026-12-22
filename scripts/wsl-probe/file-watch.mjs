// Which file changes reach a Linux file watcher under WSL: a write made from
// Windows and one made from Linux, into a folder on the Windows drive
// (under /mnt/c) and into a folder in the distribution's own file system.
// Dev servers such as Vite reload on these events, through inotify, which is
// what Node's fs.watch uses on Linux.
//
//   node scripts/wsl-probe/file-watch.mjs
//
// Run it inside a WSL distribution. It makes one scratch folder on each side
// (in the Windows user's %TEMP% and in $HOME), watches both, writes a file into
// each from Windows (PowerShell, reaching the Linux folder through
// \\wsl.localhost) and then from Linux, prints which writes produced an event,
// and deletes both folders.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

if (!process.env.WSL_DISTRO_NAME) {
  console.error('Run this inside a WSL distribution.');
  process.exit(2);
}

const powershell = (command) =>
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: '/mnt/c', encoding: 'utf8' }).trim();
const wslpath = (flag, p) => execFileSync('wslpath', [flag, p], { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const tag = `wsl-file-watch-${process.pid}`;
const folders = [
  { name: 'Windows drive', dir: path.join(wslpath('-u', powershell('$env:TEMP')), tag) },
  { name: 'Linux file system', dir: path.join(os.homedir(), tag) },
];

try {
  for (const f of folders) {
    fs.mkdirSync(f.dir);
    f.events = [];
    f.watcher = fs.watch(f.dir, (type, file) => f.events.push(`${type} ${file}`));
  }
  await sleep(500);

  for (const f of folders) {
    for (const side of ['Windows', 'Linux']) {
      const file = path.join(f.dir, `from-${side.toLowerCase()}.txt`);
      const before = f.events.length;
      if (side === 'Windows') {
        powershell(`Set-Content -LiteralPath '${wslpath('-w', file)}' -Value 'written from Windows'`);
      } else {
        fs.writeFileSync(file, 'written from Linux\n');
      }
      await sleep(3000);
      const seen = f.events.slice(before);
      const exists = fs.existsSync(file);
      console.log(
        `${f.name.padEnd(18)} ${f.dir}\n  write from ${side.padEnd(7)}: file ${exists ? 'present' : 'MISSING'}, ` +
          (seen.length ? `event (${seen.join(', ')})` : 'no event'),
      );
    }
  }
} finally {
  for (const f of folders) {
    f.watcher?.close();
    fs.rmSync(f.dir, { recursive: true, force: true });
  }
}
