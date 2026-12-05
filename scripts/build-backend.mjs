import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '..');
const backendDir = join(projectRoot, 'backend');
const buildScript = join(backendDir, 'build_backend.py');

function resolvePythonExecutable() {
  const venvPython =
    process.platform === 'win32'
      ? join(backendDir, '.venv', 'Scripts', 'python.exe')
      : join(backendDir, '.venv', 'bin', 'python');

  if (existsSync(venvPython)) {
    return venvPython;
  }

  return process.platform === 'win32' ? 'python' : 'python3';
}

const pythonExe = resolvePythonExecutable();
console.log(`[build:backend] Using Python: ${pythonExe}`);

const result = spawnSync(pythonExe, [buildScript], {
  cwd: backendDir,
  stdio: 'inherit',
});

if (result.error) {
  console.error(`[build:backend] Failed to start Python: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
