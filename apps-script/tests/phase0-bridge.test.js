const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'probes', 'DelegatedAccessBackend.gs'), 'utf8');

function backend() {
  const seen = new Map();
  const context = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key) => ({
      PHASE0_BRIDGE_SECRET: 'test-secret',
      PHASE0_ADMINS: 'j.sarabia.marin@gmail.com'
    })[key] }) },
    Utilities: {
      computeHmacSha256Signature: (value, secret) => Array.from(crypto.createHmac('sha256', secret).update(value).digest()),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes).toString('base64url')
    },
    CacheService: { getScriptCache: () => ({
      get: (key) => seen.get(key),
      put: (key, value) => seen.set(key, value)
    }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (value) => ({
      setMimeType() { return this; },
      getContentText() { return value; }
    }) }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

function signedEnvelope(overrides = {}) {
  const payloadJson = JSON.stringify({
    version: 1,
    action: 'status',
    actor: 'j.sarabia.marin@gmail.com',
    timestamp: Date.now(),
    nonce: crypto.randomUUID(),
    ...overrides
  });
  const signature = crypto.createHmac('sha256', 'test-secret').update(payloadJson).digest('base64url');
  return { payloadJson, signature };
}

function call(context, envelope) {
  return JSON.parse(context.doPost({ postData: { contents: JSON.stringify(envelope) } }).getContentText());
}

test('reconoce al administrador mediante una petición firmada', () => {
  const result = call(backend(), signedEnvelope());
  assert.equal(result.ok, true);
  assert.equal(result.admin, true);
});

test('rechaza firma falsificada, repetición y petición caducada', () => {
  const context = backend();
  const valid = signedEnvelope();
  assert.equal(call(context, { ...valid, signature: 'falsa' }).ok, false);
  assert.equal(call(context, valid).ok, true);
  assert.match(call(context, valid).error, /repetida/);
  assert.match(call(context, signedEnvelope({ timestamp: Date.now() - 180000 })).error, /caducada/);
});

test('rechaza operaciones fuera de la lista permitida', () => {
  const result = call(backend(), signedEnvelope({ action: 'addReader' }));
  assert.equal(result.ok, false);
});
