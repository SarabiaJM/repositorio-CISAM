const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const directory = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'CommitteeDecisionPlans.gs', 'CommitteeRestWrite.gs']
  .map((file) => fs.readFileSync(path.join(directory, file), 'utf8')).join('\n');
const context = {};
vm.createContext(context);
vm.runInContext(source, context);
const headers = (expression) => JSON.parse(vm.runInContext('JSON.stringify(' + expression + ')', context));
const masterHeaders = headers('CISAM_CFG.MASTER_HEADERS');
const requestHeaders = headers('cisamRequestHeaders_()');
const sheetIds = { INICIATIVAS: 1, SOLICITUDES_CAMBIO: 2, HISTORIAL_CAMBIOS: 3 };
const master = Array(masterHeaders.length).fill('');
const request = Array(requestHeaders.length).fill('');
const set = (row, names, name, value) => { row[names.indexOf(name)] = value; };
set(master, masterHeaders, 'ID', 'CISAM-073');
set(master, masterHeaders, 'Universidad', 'Universidad anterior');
set(master, masterHeaders, 'Nombre de la Actividad / Acción / Iniciativa', 'Iniciativa ficticia');
set(master, masterHeaders, 'Dirección Web / URL Específica', 'https://example.org');
set(master, masterHeaders, 'Estado', 'Pendiente');
set(master, masterHeaders, 'Publicar', 'No');
set(request, requestHeaders, 'ID de solicitud', 'CAMBIO-0001');
set(request, requestHeaders, 'ID CISAM afectado', 'CISAM-073');
set(request, requestHeaders, 'Estado de la solicitud', 'Pendiente');
set(request, requestHeaders, 'Campos que desea modificar', 'Universidad | Dirección Web / URL Específica');
set(request, requestHeaders, 'Propuesta — Universidad', 'Universidad nueva');
set(request, requestHeaders, 'Propuesta — Dirección Web / URL Específica', '[ELIMINAR]');
const base = { operationId: 'a30306b5-bb37-4cbc-85e5-71f850be0804',
  actor: 'revisora@example.org', createdAt: '2026-10-04 12:00:00' };
const initiative = (decision, reason) => context.cisamCommitteeWritePlan_(
  { ...base, caseId: 'CISAM-073', decision, reason },
  { headers: masterHeaders, row: master, rowNumber: 2 }, sheetIds);
const requestPlan = (decision, reason) => context.cisamCommitteeWritePlan_(
  { ...base, caseId: 'CAMBIO-0001', decision, reason },
  { headers: requestHeaders, row: request, rowNumber: 2,
    masterHeaders, masterRow: master, masterRowNumber: 2 }, sheetIds,
  { startRow: 2, ids: ['HIST-000001', 'HIST-000002'] });
const change = (batch, sheetId, column) => batch.requests.find((entry) =>
  entry.updateCells.range.sheetId === sheetId &&
  entry.updateCells.range.startColumnIndex === column);
const value = (entry) => entry.updateCells.rows[0].values[0].userEnteredValue.stringValue;

const approvedInitiative = initiative('Aprobada', '');
assert.equal(approvedInitiative.requests.length, 5);
assert.equal(value(change(approvedInitiative, 1, masterHeaders.indexOf('Publicar'))), 'Sí');
assert.match(value(change(approvedInitiative, 1, masterHeaders.indexOf('Observaciones_revisión'))), /\[op:/);
set(master, masterHeaders, 'Estado', 'Aprobada');
set(master, masterHeaders, 'Publicar', 'Sí');
const archived = initiative('Archivada', 'Retirada solicitada');
assert.equal(value(change(archived, 1, masterHeaders.indexOf('Publicar'))), 'No');
assert.match(value(change(archived, 1, masterHeaders.indexOf('Observaciones_revisión'))), /Retirada solicitada/);

const approvedRequest = requestPlan('Aprobada', '');
assert.equal(approvedRequest.changedCount, 2);
assert.equal(approvedRequest.requests.filter((entry) => entry.updateCells.range.sheetId === 3).length, 2);
assert.equal(value(change(approvedRequest, 1, masterHeaders.indexOf('Dirección Web / URL Específica'))), '');
assert.equal(value(change(approvedRequest, 2, requestHeaders.indexOf('Estado de la solicitud'))), 'Aprobada');
assert.equal(approvedRequest.selectorRelevant, true);

const rejected = requestPlan('Rechazada', 'No procede');
assert.equal(rejected.changedCount, 0);
assert.equal(rejected.requests.every((entry) => entry.updateCells.range.sheetId === 2), true);
assert.match(value(change(rejected, 2, requestHeaders.indexOf('Motivo o comentarios de resolución'))), /No procede \[op:/);
set(request, requestHeaders, 'Tipo de solicitud', 'Solicitar el archivo de una iniciativa');
set(request, requestHeaders, 'Justificación', 'La actividad se ha suspendido temporalmente');
set(request, requestHeaders, 'Campos que desea modificar', '');
const archiveRequest = requestPlan('Aprobada', 'Confirmado por el comité');
assert.equal(archiveRequest.changedCount, 0);
assert.equal(archiveRequest.selectorRelevant, true);
assert.equal(value(change(archiveRequest, 1, masterHeaders.indexOf('Estado'))), 'Archivada');
assert.equal(value(change(archiveRequest, 1, masterHeaders.indexOf('Publicar'))), 'No');
assert.match(value(change(archiveRequest, 1, masterHeaders.indexOf('Observaciones_revisión'))),
  /CAMBIO-0001: La actividad se ha suspendido temporalmente/);
assert.equal(archiveRequest.requests.some((entry) => entry.updateCells.range.sheetId === 3), false);
const rejectedArchive = requestPlan('Rechazada', 'Continuará en activo');
assert.equal(rejectedArchive.requests.every((entry) => entry.updateCells.range.sheetId === 2), true);
set(master, masterHeaders, 'Estado', 'Archivada');
set(master, masterHeaders, 'Publicar', 'No');
assert.throws(() => requestPlan('Aprobada', ''), /ya no está aprobada y publicada/);
console.log('Cuatro decisiones REST construidas con las reglas compartidas.');
