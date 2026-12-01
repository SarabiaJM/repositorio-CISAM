const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const directory = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'CommitteeDecisionPlans.gs', 'CommitteeOperationJournal.gs']
  .map((file) => fs.readFileSync(path.join(directory, file), 'utf8')).join('\n');
const headers = ['operationId', 'actor', 'caseId', 'decision', 'reason', 'createdAt',
  'beforeHash', 'masterBeforeHash'];
const rows = [headers];
let locked = true;
const context = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'private-journal-id-1234567890' }) },
  LockService: { getScriptLock: () => ({ waitLock: () => { locked = true; },
    hasLock: () => locked, releaseLock: () => { locked = false; } }) },
  Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (_, input) => [...crypto.createHash('sha256').update(input).digest()] }
};
vm.createContext(context);
vm.runInContext(source, context);
const masterHeaders = JSON.parse(vm.runInContext('JSON.stringify(CISAM_CFG.MASTER_HEADERS)', context));
const masterRow = Array(masterHeaders.length).fill('');
const masterSet = (name, value) => { masterRow[masterHeaders.indexOf(name)] = value; };
masterSet('ID', 'CISAM-073');
masterSet('Estado', 'Pendiente');
masterSet('Publicar', 'No');
context.phase0SheetsRequest_ = (method, endpoint, body) => {
  assert.equal(locked, true);
  assert.match(endpoint, /private-journal-id-1234567890/);
  if (method === 'get') return { values: rows.map((row) => row.slice()) };
  if (method === 'post') rows.push(body.values[0].slice());
  else throw new Error('Método no previsto.');
  return {};
};
const id = 'a30306b5-bb37-4cbc-85e5-71f850be0804';
const review = { operationId: id, caseId: 'CISAM-073', decision: 'Aprobada',
  reviewer: 'revisora@example.org', reason: '', reviewedAt: '2026-10-04 12:00:00',
  before: masterRow.slice(), masterBefore: null };
const denied = context.cisamCommitteeBeforeCommit_('revisora@example.org',
  () => ({ 'revisora@example.org': { resolve: false } }), () => true);
assert.throws(() => denied(review), /Sin permiso vigente/);
assert.equal(rows.length, 1);
const allowed = context.cisamCommitteeBeforeCommit_('revisora@example.org',
  () => ({ 'revisora@example.org': { resolve: true } }), () => true);
allowed(review);
assert.equal(rows.length, 2);
assert.equal(context.cisamCommitteeJournalFind_(id).actor, 'revisora@example.org');
assert.throws(() => allowed(review), /ya está reservado/);
assert.equal(rows.length, 2);
const readSnapshot = () => ({ headers: masterHeaders, row: masterRow });
assert.equal(context.cisamCommitteeOperationStatus_(id, review.reviewer,
  () => true, readSnapshot).state, 'not_applied');
masterSet('Estado', 'Aprobada');
masterSet('Publicar', 'Sí');
masterSet('Observaciones_revisión', '[op:' + id + ']');
assert.equal(context.cisamCommitteeOperationStatus_(id, review.reviewer,
  () => true, readSnapshot).state, 'applied');
masterSet('Estado', 'Archivada');
masterSet('Publicar', 'No');
masterSet('Observaciones_revisión', '[op:' + id + ']\nArchivo posterior [op:b30306b5-bb37-4cbc-85e5-71f850be0804]');
assert.equal(context.cisamCommitteeOperationStatus_(id, review.reviewer,
  () => true, readSnapshot).state, 'applied');
masterSet('Observaciones_revisión', 'Cambio sin marca');
assert.equal(context.cisamCommitteeOperationStatus_(id, review.reviewer,
  () => true, readSnapshot).state, 'needs_reconciliation');
console.log('Reserva privada, permiso vigente y duplicado: correctos.');
