import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { accessToken, qodercliAuth, type AuthOptions } from '@qoder-ai/qoder-agent-sdk';

export type AuthMode = 'auto' | 'local' | 'pat';
export type AuthSource = 'qodercli' | 'pat';

export interface QoderAuth {
  readonly auth: AuthOptions;
  readonly identity: string;
  readonly source: AuthSource;
}

type TokenSource = { get(): PromiseLike<string | undefined> };

function localLoginAvailable(): boolean {
  const dir = process.env.QODER_CONFIG_DIR ?? path.join(os.homedir(), '.qoder');
  try {
    return fs.statSync(path.join(dir, 'qoder-cli-credentials.json')).isFile();
  } catch {
    return false;
  }
}

function fromPat(pat: string): QoderAuth {
  return { auth: accessToken(pat), identity: pat, source: 'pat' };
}

export async function resolveAuth(
  tokenStore: TokenSource,
  mode: AuthMode = 'auto',
): Promise<QoderAuth | undefined> {
  if (mode !== 'pat' && localLoginAvailable()) {
    return { auth: qodercliAuth(), identity: 'qodercli', source: 'qodercli' };
  }
  if (mode !== 'local') {
    const pat = await tokenStore.get();
    if (pat) return fromPat(pat);
  }
  return undefined;
}

// Local sign-in is primary; a configured PAT is only the backup when it fails.
export async function patBackup(
  tokenStore: TokenSource,
  failed: QoderAuth,
): Promise<QoderAuth | undefined> {
  if (failed.source !== 'qodercli') return undefined;
  const pat = await tokenStore.get();
  return pat ? fromPat(pat) : undefined;
}