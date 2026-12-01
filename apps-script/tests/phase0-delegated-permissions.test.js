const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'probes', 'DelegatedPermissionsBackend.gs'), 'utf8');
const rolesSource = fs.readFileSync(path.join(__dirname, '..', 'probes', 'DelegatedRolesBackend.gs'), 'utf8');
const fileId = 'test_file_created_by_this_app_12345';
const target = 'nsempere@umh.es';

function setup() {
  const properties = new Map([
    ['PHASE0_BRIDGE_SECRET', 'secret-for-tests'],
    ['PHASE0_TEST_FILE_ID', fileId]
  ]);
  let permission = null;
  const requests = [];
  const context = {
    Date,
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => properties.get(key),
      setProperty: (key, value) => properties.set(key, value)
    }) },
    Utilities: {
      computeHmacSha256Signature: (value, secret) => Array.from(crypto.createHmac('sha256', secret).update(value).digest()),
      base64EncodeWebSafe: bytes => Buffer.from(bytes).toString('base64url')
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getOAuthToken: () => 'test-oauth-token' },
    UrlFetchApp: { fetch(url, options) {
      assert.equal(options.headers.Authorization, 'Bearer test-oauth-token');
      const u = new URL(url);
      requests.push([options.method, u.pathname]);
      let status = 200;
      let result = {};
      if (u.pathname === `/drive/v3/files/${fileId}` && options.method === 'get') {
        result = { id: fileId, name: 'CISAM fase 0 - prueba de permisos sin datos', mimeType: 'text/plain', trashed: false };
      } else if (u.pathname === `/drive/v3/files/${fileId}/permissions` && options.method === 'get') {
        result = { permissions: [{ id: 'owner', type: 'user', role: 'owner', emailAddress: 'jsarabia@umh.es' }, ...(permission ? [permission] : [])] };
      } else if (u.pathname === `/drive/v3/files/${fileId}/permissions` && options.method === 'post') {
        assert.equal(JSON.parse(options.payload).emailAddress, target);
        permission = { id: 'reader-id', type: 'user', role: 'reader', emailAddress: target };
        result = { id: permission.id };
      } else if (u.pathname === `/drive/v3/files/${fileId}/permissions/reader-id` && options.method === 'delete') {
        permission = null;
        status = 204;
      } else {
        throw new Error(`Unexpected Drive request: ${options.method} ${url}`);
      }
      return { getResponseCode: () => status, getContentText: () => status === 204 ? '' : JSON.stringify(result) };
    } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: value => ({
      setMimeType() { return this; }, getContentText() { return value; }
    }) }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  vm.runInContext(rolesSource, context);
  context.phase0HasCaseAccess_ = email => email === target && Boolean(permission);
  context.phase0InitializeRoles();
  return { context, properties, requests, getPermission: () => permission };
}

function envelope(action, actor = 'j.sarabia.marin@gmail.com', overrides = {}) {
  const payloadJson = JSON.stringify({
    version: 1, action, actor, target, timestamp: Date.now(), nonce: crypto.randomUUID(), ...overrides
  });
  return {
    payloadJson,
    signature: crypto.createHmac('sha256', 'secret-for-tests').update(payloadJson).digest('base64url')
  };
}

function call(env, request) {
  return JSON.parse(env.context.doPost({ postData: { contents: JSON.stringify(request) } }).getContentText());
}

test('una administradora externa concede y retira lectura solo del archivo ficticio', () => {
  const env = setup();
  const added = call(env, envelope('grantReader'));
  assert.equal(added.ok, true);
  assert.equal(added.reader, true);
  assert.equal(env.getPermission().emailAddress, target);
  const revoked = call(env, envelope('revokeReader'));
  assert.equal(revoked.ok, true);
  assert.equal(revoked.reader, false);
  assert.equal(env.getPermission(), null);
  assert.ok(env.requests.every(([, resource]) => resource.includes(fileId)));
  assert.equal([...env.properties.keys()].filter(key => key.startsWith('PHASE0_AUDIT_')).length, 2);
});

test('rechaza firma falsa, repetición, otra cuenta y actor sin rol', () => {
  const env = setup();
  const valid = envelope('grantReader');
  assert.equal(call(env, { ...valid, signature: 'falsa' }).ok, false);
  assert.equal(call(env, envelope('grantReader', 'sin-rol@example.org')).ok, false);
  assert.equal(call(env, envelope('grantReader', 'j.sarabia.marin@gmail.com', { target: 'otra@example.org' })).ok, false);
  assert.equal(call(env, envelope('grantReader', target)).ok, false);
  assert.equal(call(env, valid).ok, true);
  assert.match(call(env, valid).error, /repetida/);
  assert.equal(env.getPermission().emailAddress, target);
});

test('una revocación administrativa tiene efecto inmediato', () => {
  const env = setup();
  assert.equal(call(env, envelope('status')).admin, true);
  assert.equal(call(env, envelope('status')).resolve, false);
  env.properties.set('PHASE0_ROLES', JSON.stringify({ 'jsarabia@umh.es': { admin: true } }));
  assert.equal(call(env, envelope('status')).admin, false);
  assert.equal(call(env, envelope('grantReader')).ok, false);
  assert.equal(env.getPermission(), null);
});

test('el puente firmado transmite ficha y resolución del comité sin confiar en el actor del navegador', () => {
  const env = setup();
  env.context.cisamCommitteeCase_ = (caseId, actor) => ({ ok: true, caseId, actor });
  env.context.cisamCommitteeList_ = actor => ({ ok: true, actor, cases: [] });
  env.context.cisamCommitteeBackendResolve_ = payload => ({ ok: true,
    actor: payload.actor, caseId: payload.caseId, operationId: payload.operationId });
  const operationId = crypto.randomUUID();
  const caseResult = call(env, envelope('committeeCase', 'j.sarabia.marin@gmail.com',
    { caseId: 'CISAM-073', target: undefined }));
  assert.equal(caseResult.actor, 'j.sarabia.marin@gmail.com');
  assert.equal(caseResult.caseId, 'CISAM-073');
  const listResult = call(env, envelope('committeeList', 'j.sarabia.marin@gmail.com',
    { target: undefined }));
  assert.equal(listResult.actor, 'j.sarabia.marin@gmail.com');
  assert.deepEqual(listResult.cases, []);
  const request = envelope('committeeResolve', 'j.sarabia.marin@gmail.com',
    { caseId: 'CISAM-073', decision: 'Aprobada', operationId, target: undefined });
  assert.equal(call(env, request).operationId, operationId);
  assert.match(call(env, request).error, /repetida/);
  assert.match(call(env, envelope('committeeCase', 'j.sarabia.marin@gmail.com',
    { caseId: 'OTRO-073', target: undefined })).error, /no válida/);
});

test('los roles exigen lectura y quedan auditados', () => {
  const env = setup();
  assert.match(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'admin', enabled: true })).error, /lectura/);
  assert.equal(call(env, envelope('grantReader')).ok, true);
  assert.equal(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'resolve', enabled: true })).enabled, true);
  assert.equal(call(env, envelope('status', target)).resolve, true);
  assert.equal(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'admin', enabled: true })).enabled, true);
  const member = call(env, envelope('memberStatus'));
  assert.deepEqual([member.reader, member.resolve, member.admin], [true, true, true]);
  assert.match(call(env, envelope('revokeReader')).error, /Desactive primero/);
  assert.equal(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'admin', enabled: false })).enabled, false);
  assert.equal(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'resolve', enabled: false })).enabled, false);
  assert.equal(call(env, envelope('status', target)).resolve, false);
  assert.equal(call(env, envelope('revokeReader')).reader, false);
  const audits = [...env.properties.entries()].filter(([key]) => key.startsWith('PHASE0_AUDIT_')).map(([, value]) => JSON.parse(value));
  assert.equal(audits.filter(a => a.action === 'setRole' && a.result === 'verified').length, 4);
});

test('rechaza autoasignación, valores inválidos y rol de administrador revocado', () => {
  const env = setup();
  assert.equal(call(env, envelope('grantReader')).ok, true);
  assert.equal(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'admin', enabled: true })).ok, true);
  assert.match(call(env, envelope('setRole', target, { role: 'admin', enabled: true })).error, /propio/);
  assert.match(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'owner', enabled: true })).error, /Rol no permitido/);
  assert.match(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'admin', enabled: 'true' })).error, /Estado de rol/);
  env.properties.set('PHASE0_ROLES', JSON.stringify({ 'jsarabia@umh.es': { admin: true } }));
  assert.match(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'resolve', enabled: true })).error, /administración/);
});

test('una nueva administradora puede relevar y restaurar a otra', () => {
  const env = setup();
  assert.equal(call(env, envelope('grantReader')).ok, true);
  assert.equal(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'admin', enabled: true })).enabled, true);
  assert.equal(call(env, envelope('setRole', target, {
    target: 'j.sarabia.marin@gmail.com', role: 'admin', enabled: false
  })).enabled, false);
  assert.equal(call(env, envelope('status', 'j.sarabia.marin@gmail.com')).admin, false);
  assert.equal(call(env, envelope('setRole', target, {
    target: 'j.sarabia.marin@gmail.com', role: 'admin', enabled: true
  })).enabled, true);
  assert.equal(call(env, envelope('status', 'j.sarabia.marin@gmail.com')).admin, true);
  assert.equal(call(env, envelope('setRole', 'j.sarabia.marin@gmail.com', { role: 'admin', enabled: false })).enabled, false);
  assert.equal(call(env, envelope('revokeReader')).reader, false);
});
