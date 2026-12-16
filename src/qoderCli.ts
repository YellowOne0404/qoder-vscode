import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawn } from 'node:child_process';
import * as vscode from 'vscode';

const POLL_INTERVAL_MS = 500;
const INSTALL_TIMEOUT_MS = 10 * 60 * 1000;
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;
const VALIDATION_TIMEOUT_MS = 60 * 1000;
const VERSION_TIMEOUT_MS = 15 * 1000;

export interface QoderCliStatus {
  readonly installed: boolean;
  readonly executablePath?: string;
  readonly loggedIn: boolean;
}

export interface CredentialFingerprint {
  readonly exists: boolean;
  readonly mtimeMs: number;
  readonly ctimeMs: number;
  readonly size: number;
}

export interface InstallerTerminal {
  readonly shellPath: string;
  readonly shellArgs: readonly string[];
}

export type QoderCliSetupResult =
  | { readonly status: 'ready'; readonly executablePath: string }
  | { readonly status: 'cancelled'; readonly message: string }
  | { readonly status: 'failed'; readonly message: string };

export type CredentialWaitResult = 'changed' | 'closed' | 'timeout' | 'cancelled';

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

function executableCandidates(): string[] {
  const candidates: string[] = [];
  const explicit = process.env.QODERCLI_PATH;
  if (explicit) candidates.push(unquote(explicit));

  const home = os.homedir();
  if (process.platform === 'win32') {
    candidates.push(path.join(home, '.qoder', 'bin', 'qodercli', 'qodercli.exe'));
  } else {
    candidates.push(
      path.join(home, '.qoder', 'bin', 'qodercli', 'qodercli'),
      path.join(home, '.qoder', 'bin', 'qodercli'),
      path.join(home, '.local', 'bin', 'qodercli'),
    );
  }

  const executableName = process.platform === 'win32' ? 'qodercli.exe' : 'qodercli';
  for (const entry of (process.env.PATH ?? '').split(path.delimiter)) {
    const directory = unquote(entry);
    if (directory) candidates.push(path.join(directory, executableName));
  }
  return [...new Set(candidates)];
}

function isExecutableFile(candidate: string): boolean {
  try {
    if (!fs.statSync(candidate).isFile()) return false;
    if (process.platform !== 'win32') fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveQoderCliExecutable(): string | undefined {
  return executableCandidates().find(isExecutableFile);
}

export function qoderConfigDir(): string {
  return process.env.QODER_CONFIG_DIR ?? path.join(os.homedir(), '.qoder');
}

export function qoderCredentialsPath(): string {
  return path.join(qoderConfigDir(), 'qoder-cli-credentials.json');
}

export function localLoginAvailable(): boolean {
  try {
    return fs.statSync(qoderCredentialsPath()).isFile();
  } catch {
    return false;
  }
}

export function credentialFingerprint(): CredentialFingerprint {
  try {
    const stat = fs.statSync(qoderCredentialsPath());
    return {
      exists: stat.isFile(),
      mtimeMs: stat.mtimeMs,
      ctimeMs: stat.ctimeMs,
      size: stat.size,
    };
  } catch {
    return { exists: false, mtimeMs: 0, ctimeMs: 0, size: 0 };
  }
}

export function credentialsChanged(
  before: CredentialFingerprint,
  after: CredentialFingerprint,
): boolean {
  if (!before.exists) return after.exists;
  return after.exists && (
    before.mtimeMs !== after.mtimeMs ||
    before.ctimeMs !== after.ctimeMs ||
    before.size !== after.size
  );
}

export function getQoderCliStatus(): QoderCliStatus {
  const executablePath = resolveQoderCliExecutable();
  return {
    installed: executablePath !== undefined,
    executablePath,
    loggedIn: localLoginAvailable(),
  };
}

export function installerTerminal(
  platform: NodeJS.Platform = process.platform,
): InstallerTerminal | undefined {
  if (platform === 'win32') {
    return {
      shellPath: 'powershell.exe',
      shellArgs: [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        'irm https://qoder.com/install.ps1 | iex',
      ],
    };
  }
  if (platform === 'darwin' || platform === 'linux') {
    return {
      shellPath: '/bin/bash',
      shellArgs: ['-lc', 'curl -fsSL https://qoder.com/install | bash'],
    };
  }
  return undefined;
}

function runProcess(
  executable: string,
  args: readonly string[],
  timeoutMs: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(executable, [...args], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } catch {
      resolve(false);
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (success: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(success);
    };
    timer = setTimeout(() => {
      child.kill();
      finish(false);
    }, timeoutMs);
    child.once('error', () => finish(false));
    child.once('exit', (code) => finish(code === 0));
  });
}

export function validateQoderCliExecutable(executable: string): Promise<boolean> {
  return runProcess(executable, ['--version'], VERSION_TIMEOUT_MS);
}

export function validateQoderCliLogin(executable: string): Promise<boolean> {
  return runProcess(executable, ['--list-models'], VALIDATION_TIMEOUT_MS);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function waitForCredentialsChange(
  before: CredentialFingerprint,
  options: {
    readonly timeoutMs: number;
    readonly intervalMs?: number;
    readonly isClosed?: () => boolean;
    readonly isDisposed?: () => boolean;
  },
): Promise<CredentialWaitResult> {
  const intervalMs = Math.max(1, options.intervalMs ?? POLL_INTERVAL_MS);
  const deadline = Date.now() + options.timeoutMs;
  while (Date.now() < deadline) {
    if (options.isDisposed?.()) return 'cancelled';
    if (credentialsChanged(before, credentialFingerprint())) return 'changed';
    if (options.isClosed?.()) return 'closed';
    await delay(Math.min(intervalMs, Math.max(1, deadline - Date.now())));
  }
  if (options.isDisposed?.()) return 'cancelled';
  return credentialsChanged(before, credentialFingerprint()) ? 'changed' : 'timeout';
}

function trackTerminal(terminal: vscode.Terminal): {
  isClosed(): boolean;
  dispose(): void;
} {
  let closed = false;
  const subscription = vscode.window.onDidCloseTerminal((candidate) => {
    if (candidate === terminal) closed = true;
  });
  return {
    isClosed: () => closed,
    dispose: () => subscription.dispose(),
  };
}

export class QoderCliSetup implements vscode.Disposable {
  private running: Promise<QoderCliSetupResult> | undefined;
  private disposed = false;

  public constructor(
    private readonly validateLogin: (executable: string) => Promise<boolean> =
      validateQoderCliLogin,
  ) {}

  public setup(): Promise<QoderCliSetupResult> {
    if (this.running) return this.running;
    const running = this.run().finally(() => {
      if (this.running === running) this.running = undefined;
    });
    this.running = running;
    return running;
  }

  public dispose(): void {
    this.disposed = true;
  }

  private async run(): Promise<QoderCliSetupResult> {
    if (this.disposed) return { status: 'cancelled', message: 'Qoder CLI 配置已取消。' };

    let executable = resolveQoderCliExecutable();
    if (!executable) {
      const installer = installerTerminal();
      if (!installer) {
        return {
          status: 'failed',
          message: '当前平台不支持自动安装 Qoder CLI，请手动安装或配置 PAT。',
        };
      }
      const action = await vscode.window.showWarningMessage(
        '未检测到 Qoder CLI。是否打开终端并运行官方安装脚本？',
        { modal: true },
        '继续安装',
        '取消',
      );
      if (this.disposed) return { status: 'cancelled', message: 'Qoder CLI 配置已取消。' };
      if (action !== '继续安装') {
        return { status: 'cancelled', message: '已取消 Qoder CLI 安装，可改为配置 PAT。' };
      }
      executable = await this.install(installer);
      if (!executable) {
        return {
          status: 'failed',
          message: '未检测到可执行的 Qoder CLI。请查看安装终端输出，确认后重试。',
        };
      }
    }

    const hadCredentials = localLoginAvailable();
    if (hadCredentials && await this.validate(executable)) {
      return { status: 'ready', executablePath: executable };
    }

    const action = await vscode.window.showInformationMessage(
      hadCredentials
        ? '本机 Qoder CLI 登录验证失败。是否重新登录？'
        : 'Qoder CLI 已安装。请登录后继续。',
      { modal: true },
      '打开登录',
      '取消',
    );
    if (this.disposed) return { status: 'cancelled', message: 'Qoder CLI 配置已取消。' };
    if (action !== '打开登录') {
      return { status: 'cancelled', message: '已取消 Qoder CLI 登录，可改为配置 PAT。' };
    }

    const before = credentialFingerprint();
    const loginResult = await this.login(executable, before);
    if (loginResult === 'cancelled') {
      return { status: 'cancelled', message: 'Qoder CLI 配置已取消。' };
    }
    if (loginResult !== 'changed') {
      return {
        status: 'failed',
        message: loginResult === 'closed'
          ? '登录终端已关闭，但未检测到新的登录凭据。请重新执行登录。'
          : '等待登录超时。请完成浏览器登录后重新执行命令。',
      };
    }
    if (!await this.validate(executable)) {
      return {
        status: 'failed',
        message: '已检测到登录凭据变化，但账号验证失败。请检查网络或重新登录。',
      };
    }
    return { status: 'ready', executablePath: executable };
  }

  private async validate(executable: string): Promise<boolean> {
    try {
      return await this.validateLogin(executable);
    } catch {
      return false;
    }
  }

  private async install(installer: InstallerTerminal): Promise<string | undefined> {
    let terminal: vscode.Terminal;
    try {
      terminal = vscode.window.createTerminal({
        name: 'Qoder CLI Install',
        shellPath: installer.shellPath,
        shellArgs: [...installer.shellArgs],
      });
    } catch {
      return undefined;
    }
    const close = trackTerminal(terminal);
    terminal.show();
    const deadline = Date.now() + INSTALL_TIMEOUT_MS;
    try {
      while (!this.disposed && Date.now() < deadline) {
        const candidate = resolveQoderCliExecutable();
        if (candidate && await validateQoderCliExecutable(candidate)) return candidate;
        if (close.isClosed()) break;
        await delay(POLL_INTERVAL_MS);
      }
      if (this.disposed) return undefined;
      const candidate = resolveQoderCliExecutable();
      return candidate && await validateQoderCliExecutable(candidate)
        ? candidate
        : undefined;
    } finally {
      close.dispose();
    }
  }

  private async login(
    executable: string,
    before: CredentialFingerprint,
  ): Promise<CredentialWaitResult> {
    let terminal: vscode.Terminal;
    try {
      terminal = vscode.window.createTerminal({
        name: 'Qoder CLI Login',
        shellPath: executable,
        shellArgs: ['login'],
      });
    } catch {
      return 'closed';
    }
    const close = trackTerminal(terminal);
    terminal.show();
    try {
      return await waitForCredentialsChange(before, {
        timeoutMs: LOGIN_TIMEOUT_MS,
        intervalMs: POLL_INTERVAL_MS,
        isClosed: close.isClosed,
        isDisposed: () => this.disposed,
      });
    } finally {
      close.dispose();
    }
  }
}
