const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const directory = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'Config.gs', 'CommitteeDecisionPlans.gs', 'ReviewWorkflow.gs'].map((file) =>
  fs.readFileSync(path.join(directory, file), 'utf8')).join('\n');

function scenario(decision, options = {}) {
  let locked = false;
  const batches = [];
  const context = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key) =>
      key === 'CISAM_CONTROL_REQUIRED' && options.controlRequired ? 'true' : null }) },
    LockService: { getScriptLock: () => ({
      waitLock: () => { locked = true; },
      hasLock: () => locked,
      releaseLock: () => { locked = false; }
    }) },
    Utilities: { formatDate: () => '2026-10-04 12:00:00' }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  const headers = (expression) => JSON.parse(vm.runInContext('JSON.stringify(' + expression + ')', context));
  const requestHeaders = headers('cisamRequestHeaders_()');
  const masterHeaders = headers('CISAM_CFG.MASTER_HEADERS');
  const historyHeaders = headers('CISAM_CFG.HISTORY_HEADERS');
  const request = Array(requestHeaders.length).fill('');
  const master = Array(masterHeaders.length).fill('');
  const set = (row, names, name, value) => { row[names.indexOf(name)] = value; };
  set(request, requestHeaders, 'ID de solicitud', 'CAMBIO-0001');
  set(request, requestHeaders, 'ID CISAM afectado', 'CISAM-073');
  set(request, requestHeaders, 'Estado de la solicitud', 'Pendiente');
  set(request, requestHeaders, 'Campos que desea modificar', 'Universidad | Dirección Web / URL Específica');
  set(request, requestHeaders, 'Propuesta — Universidad', 'Universidad nueva');
  set(request, requestHeaders, 'Propuesta — Dirección Web / URL Específica', '[ELIMINAR]');
  set(master, masterHeaders, 'ID', 'CISAM-073');
  set(master, masterHeaders, 'Universidad', 'Universidad anterior');
  set(master, masterHeaders, 'Dirección Web / URL Específica', 'https://example.org');
  const sheet = (id, name, names, row) => ({
    getName: () => name,
    getSheetId: () => id,
    getLastColumn: () => names.length,
    getLastRow: () => row ? 2 : 1,
    getMaxRows: () => 10,
    getRange(rowNumber, column, count, width) {
      return { getDisplayValues: () => [
        (rowNumber === 1 ? names : row || Array(names.length).fill('')).slice(column - 1, column - 1 + (width || names.length))
      ] };
    }
  });
  const requestSheet = sheet(1, 'SOLICITUDES_CAMBIO', requestHeaders, request);
  const masterSheet = sheet(2, 'INICIATIVAS', masterHeaders, master);
  const historySheet = sheet(3, 'HISTORIAL_CAMBIOS', historyHeaders, null);
  const byName = { SOLICITUDES_CAMBIO: requestSheet, INICIATIVAS: masterSheet, HISTORIAL_CAMBIOS: historySheet };
  if (options.writerMode) byName.CONTROL_COMITE = { getRange: () => ({ getDisplayValues: () =>
    [['Clave', 'Valor'], ['ESCRITURA', options.writerMode]] }) };
  const spreadsheet = { getId: () => 'test', getSheetByName: (name) => byName[name] };
  context.cisamSpreadsheet_ = () => spreadsheet;
  context.cisamFindMasterRowById_ = () => 2;
  context.cisamBatchUpdate_ = (_, updates) => {
    assert.equal(locked, true);
    batches.push(updates);
  };
  let synced = 0;
  context.actualizarSelectorIniciativas = () => { synced++; };
  const expectedValues = request.slice();
  if (options.stale) set(request, requestHeaders, 'Justificación', 'Cambio concurrente');
  let reserved = 0;
  let outcome;
  let error;
  try {
    outcome = context.cisamResolveRequestById_({
      id: 'CAMBIO-0001', expectedRow: 2, expectedValues,
      decision, reviewer: 'revisora@example.org', reason: decision === 'Rechazada' ? 'No procede' : '',
      operationId: options.operationId,
      beforeCommit: options.operationId ? (review) => {
        assert.equal(locked, true);
        assert.equal(review.operationId, options.operationId);
        reserved++;
      } : undefined
    });
  } catch (caught) { error = caught; }
  const changes = batches.flat().map(({ updateCells }) => ({
    sheetId: updateCells.range.sheetId,
    column: updateCells.range.startColumnIndex,
    values: updateCells.rows[0].values.map((item) => item.userEnteredValue.stringValue)
  }));
  const cell = (sheetId, names, name) => changes.find((change) =>
    change.sheetId === sheetId && change.column === names.indexOf(name));
  return { outcome, error, batches, changes, cell, locked, synced, reserved,
    requestHeaders, masterHeaders };
}

const approved = scenario('Aprobada');
assert.equal(approved.error, undefined);
assert.equal(approved.outcome.changedCount, 2);
assert.equal(approved.batches.length, 1);
assert.equal(approved.cell(2, approved.masterHeaders, 'Universidad').values[0], 'Universidad nueva');
assert.equal(approved.cell(2, approved.masterHeaders, 'Dirección Web / URL Específica').values[0], '');
assert.equal(approved.cell(1, approved.requestHeaders, 'Estado de la solicitud').values[0], 'Aprobada');
assert.equal(approved.changes.filter((change) => change.sheetId === 3).length, 2);
assert.equal(approved.synced, 1);
assert.equal(approved.locked, false);

const menuMode = scenario('Aprobada', { writerMode: 'MENU' });
assert.equal(menuMode.error, undefined);
const interfaceMode = scenario('Aprobada', { writerMode: 'INTERFAZ' });
assert.match(interfaceMode.error.message, /menú de respaldo no está activo/);
assert.equal(interfaceMode.batches.length, 0);
const missingRequiredControl = scenario('Aprobada', { controlRequired: true });
assert.match(missingRequiredControl.error.message, /control de modo obligatorio/);
assert.equal(missingRequiredControl.batches.length, 0);

const rejected = scenario('Rechazada');
assert.equal(rejected.error, undefined);
assert.equal(rejected.batches.length, 1);
assert.equal(rejected.changes.every((change) => change.sheetId === 1), true);
assert.equal(rejected.cell(1, rejected.requestHeaders, 'Estado de la solicitud').values[0], 'Rechazada');
assert.equal(rejected.synced, 0);

const stale = scenario('Aprobada', { stale: true });
assert.match(stale.error.message, /ha cambiado durante la revisión/);
assert.equal(stale.batches.length, 0);
assert.equal(stale.locked, false);

const journaled = scenario('Rechazada', {
  operationId: 'a30306b5-bb37-4cbc-85e5-71f850be0804'
});
assert.equal(journaled.reserved, 1);
assert.match(journaled.cell(1, journaled.requestHeaders,
  'Motivo o comentarios de resolución').values[0], /\[op:a30306b5-bb37-4cbc-85e5-71f850be0804\]/);

console.log('Cuatro casos de resolución de solicitudes correctos.');
