import { app } from 'electron';
import { ChildProcess, execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface BackendManagerOptions {
  host?: string;
  port?: number;
}

/**
 * Manages the bundled PyInstaller FastAPI transcription server sidecar process.
 * - In production (`app.isPackaged === true`), spawns the bundled executable from
 *   `process.resourcesPath/transcribe-server/` and cleans up the full process tree on quit.
 * - In development (`app.isPackaged === false`), skips spawning so developers can run
 *   `uvicorn app.main:app --port 8765` manually.
 */
export class BackendManager {
  private child: ChildProcess | null = null;
  private isStopping = false;
  private readonly host: string;
  private readonly port: number;

  constructor(options: BackendManagerOptions = {}) {
    this.host = options.host ?? '127.0.0.1';
    this.port = options.port ?? 8765;
  }

  getExecutablePath(): string {
    const binName =
      process.platform === 'win32' ? 'transcribe-server.exe' : 'transcribe-server';
    return join(process.resourcesPath, 'transcribe-server', binName);
  }

  start(): void {
    if (!app.isPackaged) {
      console.info(
        `[BackendManager] Development mode detected; skipping sidecar spawn. Connect to http://${this.host}:${this.port} manually.`,
      );
      return;
    }

    if (this.child && !this.child.killed) {
      return;
    }

    const exePath = this.getExecutablePath();
    if (!existsSync(exePath)) {
      console.warn(
        `[BackendManager] Bundled transcription backend not found at ${exePath}. Audio-to-Tab will remain offline.`,
      );
      return;
    }

    this.isStopping = false;
    console.info(`[BackendManager] Spawning transcription sidecar: ${exePath}`);

    const proc = spawn(
      exePath,
      ['--host', this.host, '--port', String(this.port)],
      {
        cwd: dirname(exePath),
        stdio: 'pipe',
        windowsHide: true,
      },
    );

    this.child = proc;

    proc.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8').trim();
      if (text) {
        console.info(`[Backend] ${text}`);
      }
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8').trim();
      if (text) {
        console.warn(`[Backend] ${text}`);
      }
    });

    proc.on('error', (err) => {
      console.error(`[BackendManager] Sidecar process error: ${err.message}`);
    });

    proc.on('exit', (code, signal) => {
      if (!this.isStopping) {
        console.warn(
          `[BackendManager] Sidecar exited unexpectedly (code=${code}, signal=${signal}).`,
        );
      }
      if (this.child === proc) {
        this.child = null;
      }
    });
  }

  stop(): void {
    const proc = this.child;
    if (!proc) return;

    this.isStopping = true;
    const pid = proc.pid;
    this.child = null;

    if (!pid) return;

    try {
      if (process.platform === 'win32') {
        // Kill entire process tree on Windows so no orphan Python/ONNX workers remain
        execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } else {
        proc.kill('SIGTERM');
      }
    } catch {
      // Process may have already exited cleanly
    }
  }
}
