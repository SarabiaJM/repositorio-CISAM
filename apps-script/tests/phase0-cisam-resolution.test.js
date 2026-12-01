const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', 'probes');
const context = {};
vm.createContext(context);
for (const name of ['Phase0CisamFixture.gs', 'Phase0CisamResolution.gs']) {
  vm.runInContext(fs.readFileSync(path.join(root, name), 'utf8'), context);
}
const spec = JSON.parse(vm.runInContext('JSON.stringify(phase0FixtureSpecification_())', context));
const rows = { master: spec[0].rows, request: spec[1].rows, history: [] };
context.phase0FixtureIdForAccess_ = () => 'fixture-id';
context.phase0HasFixtureAccess_ = () => true;
context.phase0CisamFixtureRows_ = () => rows;
context.phase0CisamSheetIds_ = () =>
  ({ INICIATIVAS: 1, SOLICITUDES_CAMBIO: 2, HISTORIAL_CAMBIOS: 3 });
context.phase0CisamOperationRows_ = () => [[
  '00000000-0000-4000-8000-000000000001', 'jsarabia@umh.es',
  'APPROVE_REQUEST', 'SOL-900001', 'Pendiente', '2026-10-04 13:00:00'
]];
assert.equal(context.phase0CisamFindOperation_(
  '00000000-0000-4000-8000-000000000001').reason, '');

function apply(requests) {
  const destinations = { 1: rows.master, 2: rows.request, 3: rows.history };
  for (const { updateCells } of requests) {
    const { sheetId, startRowIndex, startColumnIndex } = updateCells.range;
    const target = destinations[sheetId];
    const row = startRowIndex - 1;
    target[row] ||= [];
    target[row][startColumnIndex] = updateCells.rows[0].values[0].userEnteredValue.stringValue;
  }
}
function scenario(decision, caseId, reason = '') {
  const before = context.phase0CisamBefore_(decision, rows);
  const intent = { operationId: '00000000-0000-4000-8000-000000000001',
    actor: 'jsarabia@umh.es', decision, caseId, before,
    at: '2026-10-04 13:00:00', reason };
  apply(context.phase0CisamWriteRequests_('fixture-id', intent, rows));
  const result = context.phase0CisamOperationStatusUnlocked_({ actor: intent.actor }, intent);
  assert.equal(result.state, 'applied', decision);
  assert.throws(() => context.phase0CisamBefore_(decision, rows),
    /ya cambió|estado previo esperado/);
}

scenario('APPROVE_REQUEST', 'SOL-900001');
assert.equal(rows.history[0][0], 'HIST-900001');
assert.equal(rows.history[0][6], 'Descripción anterior inventada.');
assert.equal(rows.history[0][7], 'Descripción nueva inventada.');
scenario('ARCHIVE_INITIATIVE', 'CISAM-900002',
  'Retirada ficticia solicitada por la universidad');
scenario('APPROVE_INITIATIVE', 'CISAM-900001');
assert.throws(() => context.phase0CisamDecision_({
  decision: 'ARCHIVE_INITIATIVE', caseId: 'CISAM-900002', reason: ''
}), /motivo explícito/);
assert.throws(() => context.phase0CisamDecision_({
  decision: 'APPROVE_INITIATIVE', caseId: 'CISAM-900002', reason: ''
}), /fuera de los expedientes/);
