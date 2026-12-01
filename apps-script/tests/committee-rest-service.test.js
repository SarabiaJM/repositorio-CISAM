const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const directory = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'CommitteeDecisionPlans.gs',
  'CommitteeOperationJournal.gs', 'CommitteeRestSnapshot.gs',
  'CommitteeRestWrite.gs', 'CommitteeRestService.gs']
  .map((file) => fs.readFileSync(path.join(directory, file), 'utf8')).join('\n');
const sourceId = 'source-fixture-123456789012345';
const journalId = 'private-journal-123456789012345';
const actor = 'revisora@example.org';
let locked = false;
let resolve = false;
let batchCalls = 0;
let loseResponse = true;
let flipModeAfterGate = false;
let modeAtFirstBatch = '';
const properties = { CISAM_COMMITTEE_SOURCE_ID: sourceId,
  CISAM_COMMITTEE_JOURNAL_ID: journalId,
  CISAM_COMMITTEE_JOURNAL_TITLE: 'Registro privado ficticio',
  CISAM_COMMITTEE_JOURNAL_OWNER: 'propietaria@example.org',
  CISAM_COMMITTEE_SOURCE_TITLE: 'Copia ficticia',
  CISAM_COMMITTEE_SOURCE_OWNER: 'propietaria@example.org' };
const context = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: (key) => properties[key] }) },
  LockService: { getScriptLock: () => ({ waitLock: () => { locked = true; },
    hasLock: () => locked, releaseLock: () => { locked = false; } }) },
  Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (_, input) => [...crypto.createHash('sha256').update(input).digest()],
    formatDate: () => '2026-10-04 12:00:00' }
};
vm.createContext(context);
vm.runInContext(source, context);
const headers = (expression) => JSON.parse(vm.runInContext('JSON.stringify(' + expression + ')', context));
const masterHeaders = headers('CISAM_CFG.MASTER_HEADERS');
const requestHeaders = headers('cisamRequestHeaders_()');
const historyHeaders = headers('CISAM_CFG.HISTORY_HEADERS');
const journalHeaders = headers('CISAM_COMMITTEE_JOURNAL_HEADERS');
const master = Array(masterHeaders.length).fill('');
const request = Array(requestHeaders.length).fill('');
const requestToReject = Array(requestHeaders.length).fill('');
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
set(requestToReject, requestHeaders, 'ID de solicitud', 'CAMBIO-0002');
set(requestToReject, requestHeaders, 'ID CISAM afectado', 'CISAM-073');
set(requestToReject, requestHeaders, 'Estado de la solicitud', 'Pendiente');
const data = { INICIATIVAS: [masterHeaders, master],
  SOLICITUDES_CAMBIO: [requestHeaders, request, requestToReject],
  HISTORIAL_CAMBIOS: [historyHeaders], OPERACIONES_COMITE: [journalHeaders],
  CONTROL_COMITE: [['Clave', 'Valor'], ['ESCRITURA', 'INTERFAZ']] };
const ids = { INICIATIVAS: 1, SOLICITUDES_CAMBIO: 2, HISTORIAL_CAMBIOS: 3 };
const rowCount = { INICIATIVAS: 10, SOLICITUDES_CAMBIO: 10, HISTORIAL_CAMBIOS: 2 };
const byId = { 1: 'INICIATIVAS', 2: 'SOLICITUDES_CAMBIO', 3: 'HISTORIAL_CAMBIOS' };
context.phase0SheetsRequest_ = (method, endpoint, body) => {
  assert.equal(locked, true);
  const isJournal = endpoint.includes(journalId);
  if (method === 'get' && endpoint.includes('?fields=sheets(')) {
    return { sheets: Object.keys(ids).map((name) => ({ properties: {
      title: name, sheetId: ids[name], gridProperties: { rowCount: rowCount[name] }
    } })) };
  }
  if (method === 'get' && endpoint.includes('/values/')) {
    const range = decodeURIComponent(endpoint.split('/values/')[1].split('?')[0]);
    const name = range.split('!')[0];
    const lines = data[name];
    if (range === 'CONTROL_COMITE!A1:B2') return { values: lines.map((line) => line.slice()) };
    if (range.endsWith('1:1')) return { values: [lines[0].slice()] };
    if (range.endsWith('A2:A')) return { values: lines.slice(1).map((line) => [line[0]]) };
    if (range.endsWith('A1:H')) return { values: lines.map((line) => line.slice(0, 8)) };
    const exact = /!A(\d+):[A-Z]+\d+$/.exec(range);
    if (exact) return { values: [lines[Number(exact[1]) - 1].slice()] };
    throw new Error('Rango inesperado: ' + range);
  }
  if (method === 'post' && isJournal && endpoint.includes(':append')) {
    data.OPERACIONES_COMITE.push(body.values[0].slice());
    return {};
  }
  if (method === 'post' && endpoint.includes(':batchUpdate')) {
    batchCalls++;
    if (batchCalls === 1) modeAtFirstBatch = data.CONTROL_COMITE[1][1];
    body.requests.forEach((entry) => {
      if (entry.appendDimension) {
        const name = byId[entry.appendDimension.sheetId];
        rowCount[name] += entry.appendDimension.length;
        return;
      }
      const update = entry.updateCells;
      const name = byId[update.range.sheetId];
      const index = update.range.startRowIndex;
      while (data[name].length <= index) data[name].push([]);
      update.rows[0].values.forEach((value, offset) => {
        data[name][index][update.range.startColumnIndex + offset] =
          value.userEnteredValue.stringValue;
      });
    });
    if (loseResponse) { loseResponse = false; throw new Error('HTTP 404 simulado'); }
    return {};
  }
  throw new Error('Llamada REST inesperada: ' + method + ' ' + endpoint);
};
context.phase0DriveRequest_ = (method, endpoint) => {
  assert.equal(method, 'get');
  if (endpoint.includes('/permissions')) return { permissions: [
    { type: 'user', role: 'owner', emailAddress: 'propietaria@example.org' }
  ] };
  const journal = endpoint.includes(journalId);
  return { id: journal ? journalId : sourceId,
    name: journal ? 'Registro privado ficticio' : 'Copia ficticia',
    mimeType: 'application/vnd.google-apps.spreadsheet', trashed: false,
    owners: [{ emailAddress: 'propietaria@example.org' }] };
};

// El proyecto del menú tiene un bloqueo distinto y comparte las filas del libro.
const menu = vm.createContext({
  Utilities: context.Utilities,
  PropertiesService: context.PropertiesService,
  LockService: { getScriptLock() {
    let held = false;
    return { waitLock: () => { held = true; }, hasLock: () => held,
      releaseLock: () => { held = false; } };
  } }
});
vm.runInContext(['CisamSchema.gs', 'CommitteeDecisionPlans.gs', 'Config.gs', 'ReviewWorkflow.gs']
  .map((file) => fs.readFileSync(path.join(directory, file), 'utf8')).join('\n'), menu);
const relayRequest = requestToReject.slice();
set(relayRequest, requestHeaders, 'ID de solicitud', 'CAMBIO-0003');
data.SOLICITUDES_CAMBIO.push(relayRequest);
menu.cisamSpreadsheet_ = () => ({
  getId: () => sourceId,
  getSheetByName: (name) => ({
    getName: () => name,
    getSheetId: () => ids[name],
    getLastRow: () => data[name].length,
    getLastColumn: () => data[name][0].length,
    getRange: (row, column, height, width) => ({
      getDisplayValues: () => data[name].slice(row - 1, row - 1 + height)
        .map((line) => line.slice(column - 1, column - 1 + width))
    })
  })
});
let menuBatches = 0;
menu.Sheets = { Spreadsheets: { batchUpdate(body, book) {
  assert.equal(book, sourceId);
  assert.equal(locked, false);
  menuBatches++;
  for (const { updateCells: update } of body.requests) {
    const row = data[byId[update.range.sheetId]][update.range.startRowIndex];
    row[update.range.startColumnIndex] = update.rows[0].values[0].userEnteredValue.stringValue;
  }
} } };
const menuDecision = { id: 'CAMBIO-0003', expectedValues: relayRequest.slice(),
  decision: 'Rechazada', reviewer: actor, reason: 'Ensayo de relevo' };

const dependencies = { readRoles: () => {
  if (flipModeAfterGate) {
    // Otro proyecto pone TRANSICION tras la lectura de la compuerta.
    data.CONTROL_COMITE[1][1] = 'TRANSICION';
    assert.throws(() => menu.cisamResolveRequestById_(menuDecision), /Modo actual: TRANSICION/);
    assert.equal(menuBatches, 0);
    flipModeAfterGate = false;
  }
  return { [actor]: { resolve } };
},
  hasEffectiveRead: (email) => email === actor,
  verifySource: context.cisamCommitteeVerifySource_ };
const hash = (row) => context.cisamCommitteeHash_(row);
const first = { operationId: 'a30306b5-bb37-4cbc-85e5-71f850be0804',
  caseId: 'CISAM-073', decision: 'Aprobada', reason: '', expectedHash: hash(master) };
assert.throws(() => context.cisamCommitteeResolveRest_(first, actor, dependencies), /Sin permiso vigente/);
assert.equal(data.OPERACIONES_COMITE.length, 1);
resolve = true;
flipModeAfterGate = true;
const applied = context.cisamCommitteeResolveRest_(first, actor, dependencies);
assert.equal(applied.state, 'applied');
assert.equal(applied.recovered, true);
assert.equal(batchCalls, 1);
assert.equal(modeAtFirstBatch, 'TRANSICION');
assert.equal(data.OPERACIONES_COMITE.length, 2);
assert.equal(locked, false);
data.CONTROL_COMITE[1][1] = 'MENU';
assert.equal(context.cisamCommitteeResolveRest_(first, actor, dependencies).state, 'applied');
assert.equal(menu.cisamResolveRequestById_(menuDecision).decision, 'Rechazada');
assert.equal(relayRequest[requestHeaders.indexOf('Estado de la solicitud')], 'Rechazada');
assert.throws(() => menu.cisamResolveRequestById_(menuDecision), /ha cambiado durante la revisión/);
assert.equal(menuBatches, 1);
data.CONTROL_COMITE[1][1] = 'INTERFAZ';
assert.throws(() => menu.cisamResolveRequestById_(menuDecision), /Modo actual: INTERFAZ/);
assert.equal(context.cisamCommitteeResolveRest_(first, actor, dependencies).state, 'applied');
assert.equal(batchCalls, 1);
assert.throws(() => context.cisamCommitteeResolveRest_({ ...first,
  operationId: 'c30306b5-bb37-4cbc-85e5-71f850be0804' }, actor, dependencies),
  /ha cambiado desde la consulta/);
assert.equal(data.OPERACIONES_COMITE.length, 2);

const second = { operationId: 'b30306b5-bb37-4cbc-85e5-71f850be0804',
  caseId: 'CAMBIO-0001', decision: 'Aprobada', reason: '',
  expectedHash: hash(request), expectedMasterHash: hash(master) };
const changed = context.cisamCommitteeResolveRest_(second, actor, dependencies);
assert.equal(changed.state, 'applied');
assert.equal(changed.recovered, false);
assert.equal(batchCalls, 2);
assert.equal(data.HISTORIAL_CAMBIOS.length, 3);
assert.equal(data.HISTORIAL_CAMBIOS[1][0], 'HIST-000001');
assert.equal(data.HISTORIAL_CAMBIOS[2][0], 'HIST-000002');
assert.equal(rowCount.HISTORIAL_CAMBIOS, 3);
assert.equal(data.INICIATIVAS[1][masterHeaders.indexOf('Dirección Web / URL Específica')], '');
const archive = context.cisamCommitteeResolveRest_({
  operationId: 'd30306b5-bb37-4cbc-85e5-71f850be0804', caseId: 'CISAM-073',
  decision: 'Archivada', reason: 'Retirada ficticia', expectedHash: hash(master)
}, actor, dependencies);
assert.equal(archive.state, 'applied');
assert.equal(data.INICIATIVAS[1][masterHeaders.indexOf('Publicar')], 'No');
const rejection = context.cisamCommitteeResolveRest_({
  operationId: 'e30306b5-bb37-4cbc-85e5-71f850be0804', caseId: 'CAMBIO-0002',
  decision: 'Rechazada', reason: 'No procede', expectedHash: hash(requestToReject)
}, actor, dependencies);
assert.equal(rejection.state, 'applied');
assert.equal(data.SOLICITUDES_CAMBIO[2][requestHeaders.indexOf('Estado de la solicitud')], 'Rechazada');
assert.equal(batchCalls, 4);
data.CONTROL_COMITE[1][1] = 'MENU';
assert.equal(context.cisamCommitteeResolveRest_(first, actor, dependencies).state, 'applied');
assert.throws(() => context.cisamCommitteeResolveRest_({
  operationId: 'f30306b5-bb37-4cbc-85e5-71f850be0804', caseId: 'CISAM-073',
  decision: 'Aprobada', reason: '', expectedHash: hash(master)
}, actor, dependencies), /interfaz está desactivada/);
assert.equal(batchCalls, 4);
data.CONTROL_COMITE[1][1] = 'TRANSICION';
assert.throws(() => context.cisamCommitteeResolveRest_({
  operationId: 'f30306b5-bb37-4cbc-85e5-71f850be0804', caseId: 'CISAM-073',
  decision: 'Aprobada', reason: '', expectedHash: hash(master)
}, actor, dependencies), /interfaz está desactivada/);
assert.equal(batchCalls, 4);
assert.equal(locked, false);
console.log('Autorización, respuesta perdida y cuatro decisiones REST: correctas.');
