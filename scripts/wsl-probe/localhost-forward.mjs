// Does a server listening on `localhost` inside WSL answer at `localhost` on
// Windows? WSL forwards such ports by default, and a Windows browser treats a
// page from `http://localhost` as a secure context, which WebGPU needs.
//
//   node scripts/wsl-probe/localhost-forward.mjs
//
// Run it inside a WSL distribution. It starts an HTTP server on `localhost` at
// a free port, fetches http://localhost:PORT and http://127.0.0.1:PORT from
// Windows through PowerShell, prints what came back and which Windows process
// listens on that port, and stops the server. PowerShell runs asynchronously,
// so the server can answer while it waits.
import http from 'node:http';
import { execFile } from 'node:child_process';

if (!process.env.WSL_DISTRO_NAME) {
  console.error('Run this inside a WSL distribution.');
  process.exit(2);
}

const powershell = (command) =>
  new Promise((resolve) =>
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: '/mnt/c', encoding: 'utf8' },
      (err, stdout, stderr) => resolve(err ? `failed: ${String(stderr || err.message).trim().split('\n')[0]}` : stdout.trim())));

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('answered from WSL');
});
await new Promise((resolve) => server.listen(0, 'localhost', resolve));
const { address, port } = server.address();
console.log(`WSL server listening on ${address} port ${port}`);
await new Promise((resolve) => setTimeout(resolve, 2000));
try {
  for (const host of ['localhost', '127.0.0.1']) {
    const url = `http://${host}:${port}`;
    console.log(`Windows fetch of ${url}: ` +
      await powershell(`(Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 ${url}).Content`));
  }
  console.log('Windows listener on that port: ' +
    await powershell(`Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | ` +
      `ForEach-Object { $_.LocalAddress + ' ' + (Get-Process -Id $_.OwningProcess).ProcessName }`));
} finally {
  server.close();
}
