const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const probes = path.join(__dirname, '..', 'probes');
const sources = ['DelegatedPermissionsBackend.gs', 'DelegatedRolesBackend.gs',
  'Phase0CasesBackend.gs', 'Phase0OperationJournal.gs'];
const fileId = 'fictional_cases_sheet_created_by_app_12345';
const owner = 'jsarabia@umh.es';
const personal = 'j.sarabia.marin@gmail.com';
const third = 'nsempere@umh.es';
const header = ['ID', 'Tipo', 'Universidad ficticia', 'Resumen ficticio', 'Estado', 'Versión', 'Decisión', 'Actor', 'Fecha'];

function setup() {
  const properties = new Map([
    ['PHASE0_BRIDGE_SECRET', 'test-secret'], ['PHASE0_CASES_FILE_ID', fileId],
    ['PHASE0_ROLES', JSON.stringify({ [owner]: { admin: true, resolve: false }, [personal]: { admin: true, resolve: false } })]
  ]);
  const permissions = [
    { id: 'owner', type: 'user', role: 'owner', emailAddress: owner },
    { id: 'reader', type: 'user', role: 'reader', emailAddress: personal }
  ];
  const rows = [header,
    ['F0-001', 'Iniciativa nueva', 'Universidad Ejemplo A', 'Programa ficticio de mentoría', 'PENDIENTE', 1],
    ['F0-002', 'Solicitud de cambio', 'Universidad Ejemplo B', 'Cambiar un texto ficticio', 'PENDIENTE', 1]];
  const journal = [['operationId', 'actor', 'caseId', 'decision', 'expectedVersion', 'createdAt']];
  const requests = [];
  let failAfterWrite = false;
  let failAfterAppend = false;
  const context = {
    Date,
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => properties.get(key), setProperty: (key, value) => properties.set(key, value) }) },
    Utilities: {
      computeHmacSha256Signature: (value, secret) => Array.from(crypto.createHmac('sha256', secret).update(value).digest()),
      base64EncodeWebSafe: bytes => Buffer.from(bytes).toString('base64url')
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getOAuthToken: () => 'oauth' },
    UrlFetchApp: { fetch(url, options) {
      assert.equal(options.headers.Authorization, 'Bearer oauth');
      const u = new URL(url);
      requests.push([options.method, u.pathname]);
      let result;
      if (u.pathname === `/drive/v3/files/${fileId}` && options.method === 'get')
        result = { id: fileId, name: 'CISAM fase 0 - expedientes ficticios', mimeType: 'application/vnd.google-apps.spreadsheet', trashed: false };
      else if (u.pathname === `/drive/v3/files/${fileId}/permissions` && options.method === 'get')
        result = { permissions };
      else if (u.pathname === `/v4/spreadsheets/${fileId}` && options.method === 'get')
        result = { spreadsheetId: fileId, properties: { title: 'CISAM fase 0 - expedientes ficticios' }, sheets: [{ properties: { title: 'EXPEDIENTES', sheetId: 0 } }] };
      else if (u.pathname === `/v4/spreadsheets/${fileId}/values/EXPEDIENTES!A1%3AI3` && options.method === 'get')
        result = { values: rows };
      else if (u.pathname === `/v4/spreadsheets/${fileId}/values/OPERACIONES!A%3AF` && options.method === 'get')
        result = { values: journal };
      else if (u.pathname === `/v4/spreadsheets/${fileId}/values/OPERACIONES!A%3AF:append` && options.method === 'post') {
        journal.push(...JSON.parse(options.payload).values);
        if (failAfterAppend) throw new Error('Simulated lost journal response');
        result = { updates: { updatedRows: 1 } };
      }
      else if (u.pathname === `/v4/spreadsheets/${fileId}/values/EXPEDIENTES!E3%3AI3` && options.method === 'put') {
        rows[2].splice(4, 5, ...JSON.parse(options.payload).values[0]);
        if (failAfterWrite) throw new Error('Simulated lost write response');
        result = { updatedCells: 5 };
      } else throw new Error(`Unexpected request: ${options.method} ${url}`);
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify(result) };
    } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: value => ({ setMimeType() { return this; }, getContentText() { return value; } }) }
  };
  vm.createContext(context);
  for (const source of sources) vm.runInContext(fs.readFileSync(path.join(probes, source), 'utf8'), context);
  return { context, properties, permissions, rows, journal, requests,
    failAfterWrite: value => { failAfterWrite = value; },
    failAfterAppend: value => { failAfterAppend = value; } };
}

function call(env, action, actor, extras = {}) {
  const payloadJson = JSON.stringify({ version: 1, action, actor, timestamp: Date.now(), nonce: crypto.randomUUID(), ...extras });
  const signature = crypto.createHmac('sha256', 'test-secret').update(payloadJson).digest('base64url');
  return JSON.parse(env.context.doPost({ postData: { contents: JSON.stringify({ payloadJson, signature }) } }).getContentText());
}

test('solo los lectores directos consultan expedientes ficticios', () => {
  const env = setup();
  assert.equal(call(env, 'caseList', personal).cases.length, 2);
  assert.match(call(env, 'caseList', third).error, /Sin permiso/);
  assert.match(call(env, 'caseList', 'otro@example.org').error, /Sin permiso/);
  assert.ok(env.requests.every(([, p]) => p.includes(fileId)));
});

test('la resolución exige rol y lectura, cambia una vez y permite consultar el resultado', () => {
  const env = setup();
  const request = { caseId: 'F0-002', decision: 'APROBADA', expectedVersion: 1, operationId: crypto.randomUUID() };
  assert.match(call(env, 'caseResolve', personal, request).error, /Sin permiso/);
  assert.equal(env.rows[2][4], 'PENDIENTE');
  const roles = JSON.parse(env.properties.get('PHASE0_ROLES'));
  roles[personal].resolve = true;
  env.properties.set('PHASE0_ROLES', JSON.stringify(roles));
  assert.match(call(env, 'caseResolve', third, request).error, /Sin permiso/);
  const changed = call(env, 'caseResolve', personal, request);
  assert.equal(changed.ok, true);
  assert.equal(changed.status, 'RESUELTO');
  assert.equal(env.rows[2][5], 2);
  assert.equal(call(env, 'caseOperationStatus', personal, { operationId: request.operationId }).state, 'applied');
  assert.equal(call(env, 'caseResolve', personal, request).state, 'applied');
  assert.match(call(env, 'caseResolve', personal, { ...request, operationId: crypto.randomUUID() }).error, /ya fue resuelto/);
  assert.equal(env.rows[1][4], 'PENDIENTE');
  assert.equal(env.requests.filter(([method]) => method === 'put').length, 1);
  assert.equal(env.journal.length, 2);
  assert.equal(env.journal[1][0], request.operationId);
  assert.ok(env.requests.every(([, p]) => p.includes(fileId)));
});

test('si se pierde la respuesta de escritura, la consulta reconcilia sin repetirla', () => {
  const env = setup();
  const roles = JSON.parse(env.properties.get('PHASE0_ROLES'));
  roles[personal].resolve = true;
  env.properties.set('PHASE0_ROLES', JSON.stringify(roles));
  const operationId = crypto.randomUUID();
  env.failAfterWrite(true);
  assert.match(call(env, 'caseResolve', personal, {
    caseId: 'F0-002', decision: 'APROBADA', expectedVersion: 1, operationId
  }).error, /Simulated lost write response/);
  const status = call(env, 'caseOperationStatus', personal, { operationId });
  assert.equal(status.state, 'applied');
  assert.equal(env.rows[2][4], 'RESUELTO');
  assert.equal(env.requests.filter(([method]) => method === 'put').length, 1);
  assert.match(call(env, 'caseOperationStatus', third, { operationId }).error, /Sin permiso/);
});

test('una respuesta perdida al añadir el registro no duplica la intención', () => {
  const env = setup();
  const roles = JSON.parse(env.properties.get('PHASE0_ROLES'));
  roles[personal].resolve = true;
  env.properties.set('PHASE0_ROLES', JSON.stringify(roles));
  env.failAfterAppend(true);
  const operationId = crypto.randomUUID();
  const response = call(env, 'caseResolve', personal, {
    caseId: 'F0-002', decision: 'APROBADA', expectedVersion: 1, operationId
  });
  assert.equal(response.state, 'applied');
  assert.equal(env.journal.length, 2);
  assert.equal(env.requests.filter(([method, pathname]) => method === 'post' &&
    pathname.endsWith(':append')).length, 1);
  assert.equal(env.requests.filter(([method]) => method === 'put').length, 1);
});
