// Runs the server (watch mode, from TS source) and the Vite dev server together.
// Ctrl+C stops both; if either exits, the other is stopped too.
import { spawn } from 'node:child_process';

const procs = [
  ['server', ['run', 'dev', '-w', '@ironclad/server']],
  ['client', ['run', 'dev', '-w', '@ironclad/client']],
].map(([name, args]) => {
  const child = spawn('npm', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      for (const line of String(chunk).split('\n').filter(Boolean)) {
        console.log(`[${name}] ${line}`);
      }
    });
  }
  return child;
});

let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of procs) child.kill('SIGTERM');
  process.exitCode = code;
}

for (const child of procs) child.on('exit', (code) => stopAll(code ?? 0));
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
