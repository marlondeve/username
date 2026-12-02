import { spawn } from 'node:child_process';

const serverProc = spawn('npx.cmd', ['tsx', 'apps/server/src/index.ts'], {
  stdio: 'inherit',
  shell: true,
});

const webProc = spawn('npm.cmd', ['--workspace=@meritum/web', 'run', 'dev'], {
  stdio: 'inherit',
  shell: true,
});

process.on('SIGINT', () => {
  serverProc.kill();
  webProc.kill();
  process.exit(0);
});
