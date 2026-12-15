// Chạy FE + BE + AI song song, mỗi dòng log có tiền tố; Ctrl+C dừng cả ba. Không cần thư viện ngoài.
import { spawn } from 'node:child_process';

const only = process.argv.slice(2);
const all = [
  ['fe', 'dev:fe', '\x1b[36m'],
  ['be', 'dev:be', '\x1b[33m'],
  ['ai', 'dev:ai', '\x1b[35m'],
];
const picked = all.filter(([n]) => only.length === 0 || only.includes(n));
const children = [];

for (const [name, script, color] of picked) {
  const child = spawn('npm', ['run', script], { stdio: ['ignore', 'pipe', 'pipe'], shell: false, detached: true });
  const tag = (stream, out) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const l of lines) out.write(`${color}[${name}]\x1b[0m ${l}\n`);
    });
  };
  tag(child.stdout, process.stdout);
  tag(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${color}[${name}]\x1b[0m đã dừng (code ${code})`);
    stop();
  });
  children.push(child);
}

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  // Dừng cả nhóm tiến trình (npm → tsx/vite → node con), không chỉ tiến trình npm.
  for (const c of children) {
    try {
      process.kill(-c.pid, 'SIGTERM');
    } catch {
      /* đã thoát */
    }
  }
  setTimeout(() => process.exit(0), 500);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
