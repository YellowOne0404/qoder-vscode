import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import '../scripts/vscode-mock-require.cjs';

const { resolveAuth, patBackup } = await import('../out/auth.js');

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qoder-auth-test-'));
  const previous = process.env.QODER_CONFIG_DIR;
  process.env.QODER_CONFIG_DIR = dir;
  const file = path.join(dir, 'qoder-cli-credentials.json');
  return {
    setLocalLogin(present) {
      if (present) fs.writeFileSync(file, '{}');
      else fs.rmSync(file, { force: true });
    },
    tokens(pat) { return { async get() { return pat; } }; },
    restore() {
      if (previous === undefined) delete process.env.QODER_CONFIG_DIR;
      else process.env.QODER_CONFIG_DIR = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('auto prefers the local qodercli sign-in over a configured PAT', async () => {
  const f = fixture();
  try {
    f.setLocalLogin(true);
    const resolved = await resolveAuth(f.tokens('pt-secret'), 'auto');
    assert.equal(resolved.source, 'qodercli');
    assert.equal(resolved.identity, 'qodercli');
    assert.deepEqual(resolved.auth, { type: 'qodercli' });
  } finally { f.restore(); }
});

test('auto falls back to the PAT when no local sign-in exists', async () => {
  const f = fixture();
  try {
    f.setLocalLogin(false);
    const resolved = await resolveAuth(f.tokens('pt-secret'), 'auto');
    assert.equal(resolved.source, 'pat');
    assert.equal(resolved.identity, 'pt-secret');
    assert.equal(resolved.auth.type, 'accessToken');
  } finally { f.restore(); }
});

test('pat mode ignores an available local sign-in', async () => {
  const f = fixture();
  try {
    f.setLocalLogin(true);
    const resolved = await resolveAuth(f.tokens('pt-secret'), 'pat');
    assert.equal(resolved.source, 'pat');
  } finally { f.restore(); }
});

test('local mode ignores a configured PAT', async () => {
  const f = fixture();
  try {
    f.setLocalLogin(false);
    assert.equal(await resolveAuth(f.tokens('pt-secret'), 'local'), undefined);
    f.setLocalLogin(true);
    assert.equal((await resolveAuth(f.tokens(undefined), 'local')).source, 'qodercli');
  } finally { f.restore(); }
});

test('auto without a local sign-in or a PAT resolves to undefined', async () => {
  const f = fixture();
  try {
    f.setLocalLogin(false);
    assert.equal(await resolveAuth(f.tokens(undefined), 'auto'), undefined);
  } finally { f.restore(); }
});

test('a rejected local sign-in falls back to a configured PAT', async () => {
  const f = fixture();
  try {
    f.setLocalLogin(true);
    const local = await resolveAuth(f.tokens('pt-secret'), 'auto');
    const backup = await patBackup(f.tokens('pt-secret'), local);
    assert.equal(backup.source, 'pat');
    assert.equal(backup.identity, 'pt-secret');
  } finally { f.restore(); }
});

test('a rejected PAT is not retried and a missing PAT offers no backup', async () => {
  const f = fixture();
  try {
    f.setLocalLogin(false);
    const pat = await resolveAuth(f.tokens('pt-secret'), 'auto');
    assert.equal(await patBackup(f.tokens('pt-secret'), pat), undefined);
    f.setLocalLogin(true);
    const local = await resolveAuth(f.tokens(undefined), 'auto');
    assert.equal(await patBackup(f.tokens(undefined), local), undefined);
  } finally { f.restore(); }
});