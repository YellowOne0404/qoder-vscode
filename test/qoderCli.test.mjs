import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import '../scripts/vscode-mock-require.cjs';

const {
  credentialFingerprint,
  getQoderCliStatus,
  installerTerminal,
  localLoginAvailable,
  resolveQoderCliExecutable,
  waitForCredentialsChange,
} = await import('../out/qoderCli.js');

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qoder-cli-test-'));
  const previousConfig = process.env.QODER_CONFIG_DIR;
  const previousCli = process.env.QODERCLI_PATH;
  process.env.QODER_CONFIG_DIR = dir;
  delete process.env.QODERCLI_PATH;
  return {
    dir,
    credentialsPath: path.join(dir, 'qoder-cli-credentials.json'),
    restore() {
      if (previousConfig === undefined) delete process.env.QODER_CONFIG_DIR;
      else process.env.QODER_CONFIG_DIR = previousConfig;
      if (previousCli === undefined) delete process.env.QODERCLI_PATH;
      else process.env.QODERCLI_PATH = previousCli;
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('QODERCLI_PATH takes priority over PATH discovery', () => {
  const f = fixture();
  try {
    const executable = path.join(f.dir, 'custom-qodercli');
    fs.writeFileSync(executable, '');
    if (process.platform !== 'win32') fs.chmodSync(executable, 0o755);
    process.env.QODERCLI_PATH = `"${executable}"`;
    assert.equal(resolveQoderCliExecutable(), executable);
    assert.equal(getQoderCliStatus().installed, true);
  } finally {
    f.restore();
  }
});

test('local login detection follows QODER_CONFIG_DIR', () => {
  const f = fixture();
  try {
    assert.equal(localLoginAvailable(), false);
    fs.writeFileSync(f.credentialsPath, '{}');
    assert.equal(localLoginAvailable(), true);
    assert.equal(getQoderCliStatus().loggedIn, true);
  } finally {
    f.restore();
  }
});

test('installer commands match the host platform', () => {
  assert.deepEqual(installerTerminal('win32'), {
    shellPath: 'powershell.exe',
    shellArgs: [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      'irm https://qoder.com/install.ps1 | iex',
    ],
  });
  assert.deepEqual(installerTerminal('darwin'), {
    shellPath: '/bin/bash',
    shellArgs: ['-lc', 'curl -fsSL https://qoder.com/install | bash'],
  });
  assert.deepEqual(installerTerminal('linux'), {
    shellPath: '/bin/bash',
    shellArgs: ['-lc', 'curl -fsSL https://qoder.com/install | bash'],
  });
  assert.equal(installerTerminal('freebsd'), undefined);
});

test('login waiting detects credential creation without reading its contents', async () => {
  const f = fixture();
  try {
    const before = credentialFingerprint();
    const writer = setTimeout(() => fs.writeFileSync(f.credentialsPath, '{}'), 20);
    try {
      const result = await waitForCredentialsChange(before, {
        timeoutMs: 500,
        intervalMs: 5,
      });
      assert.equal(result, 'changed');
    } finally {
      clearTimeout(writer);
    }
  } finally {
    f.restore();
  }
});

test('login waiting stops when the terminal closes, times out, or is cancelled', async () => {
  const f = fixture();
  try {
    const before = credentialFingerprint();
    assert.equal(await waitForCredentialsChange(before, {
      timeoutMs: 100,
      intervalMs: 5,
      isClosed: () => true,
    }), 'closed');
    assert.equal(await waitForCredentialsChange(before, {
      timeoutMs: 10,
      intervalMs: 5,
    }), 'timeout');
    assert.equal(await waitForCredentialsChange(before, {
      timeoutMs: 100,
      intervalMs: 5,
      isDisposed: () => true,
    }), 'cancelled');
  } finally {
    f.restore();
  }
});
