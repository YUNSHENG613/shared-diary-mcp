import { spawn } from 'node:child_process';

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const host = option('--host', '127.0.0.1');
const port = option('--port', process.env.PORT || '8000');
if (!['127.0.0.1', 'localhost', '::1'].includes(host) && !process.env.DIARY_ADMIN_KEY) {
  throw new Error('Set DIARY_ADMIN_KEY before sharing a preview over the network.');
}
const env = {
  ...process.env,
  DIARY_ADMIN_KEY: process.env.DIARY_ADMIN_KEY || 'local-preview-admin',
  DIARY_DB_PATH: process.env.DIARY_DB_PATH || '/tmp/shared-diary-preview.sqlite3',
  PYTHONPATH: 'src',
};
const child = spawn(
  'python',
  ['-m', 'uvicorn', 'shared_diary.mcp_server:app', '--host', host, '--port', port, '--no-access-log'],
  { stdio: 'inherit', env },
);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', code => process.exit(code ?? 1));
