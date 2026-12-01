const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'FormSubmit.gs', 'Setup.gs']
  .map((file) => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
const context = {};
vm.createContext(context);
vm.runInContext(source, context);
const names = (expression) => JSON.parse(vm.runInContext('JSON.stringify(' + expression + ')', context));
const masterHeaders = names('CISAM_CFG.MASTER_HEADERS');
const requestHeaders = names('cisamRequestHeaders_()');
const oldHeaders = requestHeaders.slice(0, -1);
let headerRow = oldHeaders.concat(['']);
const headerSheet = {
  getLastRow: () => 2,
  getLastColumn: () => oldHeaders.length,
  getMaxColumns: () => oldHeaders.length,
  insertColumnAfter: (index) => assert.equal(index, oldHeaders.length),
  getRange: (row, column) => ({
    getDisplayValues: () => [headerRow],
    setValue: (value) => { assert.equal(row, 1); assert.equal(column, requestHeaders.length);
      headerRow[requestHeaders.length - 1] = value; }
  })
};
context.cisamEnsureArchiveRequestTypeHeader_(headerSheet);
assert.equal(headerRow.at(-1), 'Tipo de solicitud');
context.cisamEnsureArchiveRequestTypeHeader_(headerSheet);
assert.equal(headerRow.at(-1), 'Tipo de solicitud');

const masterRow = Array(masterHeaders.length).fill('');
masterRow[masterHeaders.indexOf('Estado')] = 'Aprobada';
masterRow[masterHeaders.indexOf('Publicar')] = 'Sí';
const master = { getLastColumn: () => masterHeaders.length,
  getRange: () => ({ getDisplayValues: () => [masterRow] }), getSheetId: () => 1 };
const requests = { getSheetId: () => 2 };
const processing = { getSheetId: () => 3 };
const sheets = { INICIATIVAS: master, SOLICITUDES_CAMBIO: requests,
  REGISTRO_PROCESAMIENTO: processing };
context.cisamSpreadsheet_ = () => ({ getId: () => 'fictional-book',
  getSheetByName: (name) => sheets[name] });
context.cisamHeaderMap_ = (_, headers) => ({ column: (header) => headers.indexOf(header) + 1 });
context.cisamFindMasterRowById_ = (_, __, id) => { assert.equal(id, 'CISAM-910002'); return 2; };
context.cisamNextSequentialId_ = () => 'CAMBIO-910003';
context.cisamNextDataRow_ = (sheet) => sheet === requests ? 4 : 2;
context.cisamEnsureRows_ = () => {};
context.cisamDateText_ = () => '2026-10-07 12:00:00';
context.cisamUpdateRowRequest_ = (sheetId, row, column, values) =>
  ({ sheetId, row, column, values });
let batch;
context.cisamBatchUpdate_ = (_, changes) => { batch = changes; };
const response = { getTimestamp: () => new Date(), getRespondentEmail: () => 'ficticia@example.invalid' };
const answers = {
  'Iniciativa que desea archivar': 'CISAM-910002 — Actividad ficticia',
  'Motivo de la solicitud de archivo': 'Actividad suspendida'
};
context.cisamProcessArchiveRequest_(response, answers, 'response-ficticia');
const row = batch[0].values;
assert.equal(row[requestHeaders.indexOf('ID de solicitud')], 'CAMBIO-910003');
assert.equal(row[requestHeaders.indexOf('Estado de la solicitud')], 'Pendiente');
assert.equal(row[requestHeaders.indexOf('Tipo de solicitud')], 'Solicitar el archivo de una iniciativa');
assert.equal(row[requestHeaders.indexOf('Justificación')], 'Actividad suspendida');
assert.equal(batch[1].values[4], 'ARCHIVO_OK');
assert.equal(masterRow[masterHeaders.indexOf('Estado')], 'Aprobada');
masterRow[masterHeaders.indexOf('Estado')] = 'Archivada';
assert.throws(() => context.cisamProcessArchiveRequest_(response, answers, 'otra-respuesta'),
  /Solo se puede solicitar/);
console.log('Solicitud de archivo y migración conservadora: correctas.');
