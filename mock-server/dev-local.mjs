import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const useHttps = process.argv.includes('--https');
const mockPort = process.env.MOCK_PORT || '8086';
const apiUrl = `http://127.0.0.1:${mockPort}`;
const appPort = useHttps ? 5174 : 5173;
const appScheme = useHttps ? 'https' : 'http';

async function waitReady(url, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // Wait for server boot
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

const mockProc = spawn(process.execPath, [path.join(__dirname, 'server.mjs')], {
  cwd: ROOT_DIR,
  stdio: 'inherit',
  env: { ...process.env, MOCK_PORT: mockPort },
});

let viteProc = null;
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (viteProc && !viteProc.killed) viteProc.kill();
  if (!mockProc.killed) mockProc.kill();
  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
mockProc.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`[dev-local] mock-api exited with code ${code}`);
    shutdown(code ?? 1);
  }
});

const ready = await waitReady(`${apiUrl}/readyz`);
if (!ready) {
  console.error(`[dev-local] Mock API did not become ready at ${apiUrl}/readyz`);
  shutdown(1);
}

console.log('');
console.log('===============================================================');
console.log('  Складариум PWA — Автономный режим разработки (локальные данные)');
console.log('  Авторы:      Доненко Илья и Gemini');
console.log('---------------------------------------------------------------');
console.log(`  Приложение:  ${appScheme}://127.0.0.1:${appPort}/`);
console.log(`  Mock API:    ${apiUrl}`);
console.log(`  OpenAPI:     ${apiUrl}/openapi.json`);
console.log('  Вход:        Админ (PIN 0000) | Иванова Анна (PIN 1234)');
console.log('  Сертификат:  2000000005001 (5 000 ₽) | 2000000010001 (10 000 ₽)');
console.log('  Бонусы:      +7 (913) 100-20-30 (Gold, 1 450) | KZ-100001');
console.log('  Обувь (ШК):  4600053702001 (р. 37) | 4600214302001 (р. 43)');
console.log('===============================================================');
console.log('');

const npmScript = useHttps ? 'dev' : 'dev:http';
viteProc = spawn('npm', ['run', npmScript], {
  cwd: ROOT_DIR,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, VITE_API_TARGET: apiUrl },
});

viteProc.on('exit', (code) => {
  if (!shuttingDown) shutdown(code ?? 0);
});
