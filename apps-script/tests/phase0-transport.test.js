const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'probes', 'DelegatedPermissionsFrontend.gs'), 'utf8');
const operationId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';

test('la página del comité contiene JavaScript válido y un selector de expedientes', () => {
  let html;
  const context = { HtmlService: { createHtmlOutput: value => ({ setTitle: () => { html = value; } }) } };
  vm.createContext(context);
  vm.runInContext(source, context);
  context.doGet();
  assert.match(html, /<select id="committeeCaseId">/);
  const script = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  assert.doesNotThrow(() => new vm.Script(script));
  assert.ok(script.includes('split(/\\s*\\|\\s*/)'), 'los campos deben separarse por barras verticales');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(ids.length, new Set(ids).size, 'los identificadores HTML deben ser únicos');
  for (const [, id] of script.matchAll(/getElementById\('([^']+)'\)/g)) {
    assert.ok(ids.includes(id), 'falta el elemento ' + id);
  }
});

function setup(contentStatus, statusFirst404 = false) {
  const actions = [];
  const calls = [];
  let statusCalls = 0;
  let nonceCounter = 0;
  const context = {
    Date,
    Session: { getActiveUser: () => ({ getEmail: () => 'j.sarabia.marin@gmail.com' }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => ({
      PHASE0_BACKEND_URL: 'https://script.google.com/macros/s/test/exec',
      PHASE0_BRIDGE_SECRET: 'test-secret'
    })[key] }) },
    Utilities: {
      getUuid: () => '00000000-0000-4000-8000-' + String(++nonceCounter).padStart(12, '0'),
      computeHmacSha256Signature: () => [1, 2, 3],
      base64EncodeWebSafe: () => 'signature'
    },
    UrlFetchApp: { fetch(url, options) {
      calls.push([url, options.method, options.followRedirects]);
      if (url === 'https://script.google.com/macros/s/test/exec') {
        const envelope = JSON.parse(options.payload);
        const payload = JSON.parse(envelope.payloadJson);
        actions.push(payload);
        return { getResponseCode: () => 302,
          getHeaders: () => ({ Location: 'https://script.googleusercontent.com/' + payload.action }) };
      }
      if (url.endsWith('/caseResolve')) return {
        getResponseCode: () => contentStatus,
        getHeaders: () => contentStatus === 302 ?
          ({ Location: 'https://accounts.google.com/example' }) : ({}),
        getContentText: () => contentStatus === 200 ? JSON.stringify({ ok: true, state: 'applied' }) : 'missing'
      };
      if (url.endsWith('/caseOperationStatus')) return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({ ok: true, state: 'applied', operationId })
      };
      if (url.endsWith('/committeeResolve')) return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({ ok: true, state: 'applied', operationId })
      };
      if (url.endsWith('/status')) {
        const responseCode = statusFirst404 && statusCalls++ === 0 ? 404 : 200;
        return { getResponseCode: () => responseCode, getHeaders: () => ({}),
          getContentText: () => JSON.stringify({ ok: true, actor: 'j.sarabia.marin@gmail.com' }) };
      }
      throw new Error('Unexpected URL');
    } }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { context, actions, calls };
}

test('una respuesta 404 de ContentService se distingue de la entrada y se concilia', () => {
  const env = setup(404);
  const result = env.context.phase0ApproveCase(operationId);
  assert.equal(result.state, 'applied');
  assert.equal(result.recovered, true);
  assert.equal(result.operationId, operationId);
  assert.deepEqual(env.actions.map(a => a.action), ['caseResolve', 'caseOperationStatus']);
  assert.equal(env.actions[0].operationId, operationId);
  assert.ok(env.calls.every(([, , follow]) => follow === false));
});

test('una aprobación con respuesta correcta conserva el mismo identificador', () => {
  const env = setup(200);
  const result = env.context.phase0ApproveCase(operationId);
  assert.equal(result.ok, true);
  assert.equal(result.operationId, operationId);
  assert.deepEqual(env.actions.map(a => a.action), ['caseResolve']);
});

test('rechaza un identificador inválido antes de enviar la escritura', () => {
  const env = setup(200);
  const result = env.context.phase0ApproveCase('invalido');
  assert.equal(result.ok, false);
  assert.equal(env.calls.length, 0);
});

test('un segundo 302 se atribuye al contenido y revela solo el dominio siguiente', () => {
  const env = setup(302);
  const result = env.context.phase0CallBackend_('caseResolve', {
    caseId: 'F0-002', decision: 'APROBADA', expectedVersion: 1, operationId
  });
  assert.equal(result.transport.stage, 'content');
  assert.equal(result.transport.entryStatus, 302);
  assert.equal(result.transport.contentStatus, 302);
  assert.equal(result.transport.nextHost, 'accounts.google.com');
  assert.equal(env.actions.length, 1);
});

test('reintenta una consulta de lectura tras un 404 sin escribir', () => {
  const env = setup(200, true);
  const result = env.context.phase0CallBackend_('status');
  assert.equal(result.ok, true);
  assert.equal(result.readRetry, true);
  assert.equal(result.firstTransport.stage, 'content');
  assert.deepEqual(env.actions.map(a => a.action), ['status', 'status']);
  assert.notEqual(env.actions[0].nonce, env.actions[1].nonce);
});

test('envía las dos huellas firmadas al resolver una solicitud del comité', () => {
  const env = setup(200);
  const hash = 'a'.repeat(64);
  const masterHash = 'b'.repeat(64);
  const result = env.context.phase0CommitteeResolve('CAMBIO-910001', 'Aprobada', '',
    hash, masterHash, operationId);
  assert.equal(result.ok, true);
  assert.equal(env.actions.length, 1);
  assert.equal(env.actions[0].action, 'committeeResolve');
  assert.equal(env.actions[0].expectedHash, hash);
  assert.equal(env.actions[0].expectedMasterHash, masterHash);
});
