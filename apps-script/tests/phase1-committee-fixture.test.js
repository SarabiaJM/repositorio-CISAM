const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'CommitteeDecisionPlans.gs',
  'CommitteeOperationJournal.gs', 'probes/Phase1CommitteeFixture.gs']
  .map((file) => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
const context = {};
vm.createContext(context);
vm.runInContext(source, context);
const spec = JSON.parse(vm.runInContext('JSON.stringify(phase1CommitteeFixtureSpec_())', context));
assert.deepEqual(spec.map((item) => item.name),
  ['INICIATIVAS', 'SOLICITUDES_CAMBIO', 'HISTORIAL_CAMBIOS', 'REGISTRO_PROCESAMIENTO']);
assert.deepEqual(spec[0].rows.map((row) => row[0]),
  ['CISAM-910001', 'CISAM-910002', 'CISAM-910003']);
assert.deepEqual(spec[1].rows.map((row) => row[0]),
  ['CAMBIO-910001', 'CAMBIO-910002', 'CAMBIO-910003']);
const url = spec[0].headers.indexOf('Dirección Web / URL Específica');
assert.equal(spec[0].rows[1][url], 'https://example.invalid/anterior');
const proposal = spec[1].headers.indexOf('Propuesta — Dirección Web / URL Específica');
assert.equal(spec[1].rows[0][proposal], '[ELIMINAR]');
assert.equal(spec[1].rows[2][spec[1].headers.indexOf('Tipo de solicitud')],
  'Solicitar el archivo de una iniciativa');
assert.equal(spec[1].rows[2][spec[1].headers.indexOf('Justificación')],
  'La actividad ficticia dejará de realizarse.');
const fixtureRows = {
  INICIATIVAS: [spec[0].rows[0].slice(), spec[0].rows[1].slice()],
  SOLICITUDES_CAMBIO: [spec[1].rows[0].slice(), spec[1].rows[1].slice()]
};
context.cisamCommitteeColumnLetter_ = (count) => count === spec[0].headers.length ? 'Y' : 'AF';
fixtureRows.INICIATIVAS[1][spec[0].headers.indexOf('Estado')] = 'Archivada';
let fixtureWrites = 0;
context.cisamCommitteeValues_ = (_, range) => {
  const [name, cells] = range.split('!');
  if (cells === 'A2:A') return fixtureRows[name].map((row) => [row[0]]);
  if (cells.startsWith('A4:')) return fixtureRows[name][2] ? [fixtureRows[name][2]] : [];
  throw new Error('Rango inesperado: ' + range);
};
context.phase0SheetsRequest_ = (method, endpoint, body) => {
  assert.equal(method, 'put');
  const name = body.range.split('!')[0];
  fixtureRows[name][2] = body.values[0].slice();
  fixtureWrites++;
  return {};
};
context.phase1EnsureArchiveRequestFixture_('source-fixture-123456789012345', spec);
context.phase1EnsureArchiveRequestFixture_('source-fixture-123456789012345', spec);
assert.equal(fixtureWrites, 2);
assert.equal(fixtureRows.INICIATIVAS[1][spec[0].headers.indexOf('Estado')], 'Archivada');
let controlExists = false;
let controlRows = [];
let created = 0;
let initialized = 0;
context.cisamCommitteeValues_ = () => controlRows;
context.phase0SheetsRequest_ = (method, endpoint, body) => {
  if (method === 'get' && endpoint.includes('?fields=sheets(')) {
    return { sheets: controlExists ? [{ properties: { title: 'CONTROL_COMITE' } }] : [] };
  }
  if (method === 'post' && endpoint.includes(':batchUpdate')) {
    assert.equal(body.requests[0].addSheet.properties.title, 'CONTROL_COMITE');
    controlExists = true;
    created++;
    return {};
  }
  if (method === 'put' && endpoint.includes('/values/')) {
    controlRows = body.values.map((row) => row.slice());
    initialized++;
    return {};
  }
  throw new Error('Llamada inesperada: ' + method + ' ' + endpoint);
};
context.phase1EnsureWriterControl_('source-fixture-123456789012345');
assert.deepEqual(JSON.parse(JSON.stringify(controlRows)),
  [['Clave', 'Valor'], ['ESCRITURA', 'INTERFAZ']]);
controlRows[1][1] = 'MENU';
context.phase1EnsureWriterControl_('source-fixture-123456789012345');
assert.equal(controlRows[1][1], 'MENU');
assert.equal(created, 1);
assert.equal(initialized, 1);
const oldRequestHeaders = JSON.parse(vm.runInContext(
  'JSON.stringify(cisamRequestHeaders_().slice(0, -1))', context));
let appendedColumns = 0;
let addedHeader = '';
context.cisamCommitteeValues_ = (_, range) => range === 'SOLICITUDES_CAMBIO!1:1' ?
  [oldRequestHeaders] : [];
context.cisamCommitteeColumnLetter_ = () => 'AF';
context.phase0SheetsRequest_ = (method, endpoint, body) => {
  if (method === 'get') return { sheets: [{ properties: { title: 'SOLICITUDES_CAMBIO',
    sheetId: 7, gridProperties: { columnCount: oldRequestHeaders.length } } }] };
  if (method === 'post') {
    appendedColumns += body.requests[0].appendDimension.length;
    return {};
  }
  addedHeader = body.values[0][0];
  return {};
};
context.phase1EnsureArchiveRequestTypeHeader_('source-fixture-123456789012345');
assert.equal(appendedColumns, 1);
assert.equal(addedHeader, 'Tipo de solicitud');
let held = false;
let released = false;
context.LockService = { getScriptLock: () => ({
  waitLock: () => { held = true; },
  hasLock: () => held,
  releaseLock: () => { held = false; released = true; }
}) };
context.cisamCommitteeVerifySource_ = () => 'source-fixture-123456789012345';
context.cisamCommitteeVerifyJournal_ = () => 'journal-fixture-123456789012345';
context.cisamCommitteeJournalRows_ = () => [[
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'reviewer@example.invalid', 'CISAM-910001',
  'Aprobada', '', '2026-10-06', 'before', ''
]];
context.cisamCommitteeOperationStatusUnlocked_ = () => ({ state: 'applied' });
context.cisamCommitteeReadSnapshotRest_ = () => ({});
context.console = { log: () => {} };
controlRows[1][1] = 'TRANSICION';
context.cisamCommitteeValues_ = () => controlRows;
const drain = JSON.parse(JSON.stringify(context.phase1BackendDrainAndAudit()));
assert.equal(drain.mode, 'TRANSICION');
assert.equal(drain.allApplied, true);
assert.equal(drain.operations[0].caseId, 'CISAM-910001');
assert.equal(released, true);
released = false;
controlRows[1][1] = 'INTERFAZ';
assert.throws(() => context.phase1BackendDrainAndAudit(), /TRANSICION/);
assert.equal(released, true);
console.log('Esquema de la nueva copia ficticia: correcto.');
