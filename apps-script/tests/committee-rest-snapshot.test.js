const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const directory = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'CommitteeRestSnapshot.gs'].map((file) =>
  fs.readFileSync(path.join(directory, file), 'utf8')).join('\n');
const context = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'fixture-spreadsheet-id-1234567890' }) }
};
vm.createContext(context);
vm.runInContext(source, context);
const headers = (expression) => JSON.parse(vm.runInContext('JSON.stringify(' + expression + ')', context));
const masterHeaders = headers('CISAM_CFG.MASTER_HEADERS');
const requestHeaders = headers('cisamRequestHeaders_()');
const master = Array(masterHeaders.length).fill('');
const request = Array(requestHeaders.length).fill('');
master[0] = 'CISAM-073';
request[0] = 'CAMBIO-0001';
request[requestHeaders.indexOf('ID CISAM afectado')] = 'CISAM-073';
let duplicate = false;
context.phase0SheetsRequest_ = (_, endpoint) => {
  const range = decodeURIComponent(endpoint.split('/values/')[1].split('?')[0]);
  const isMaster = range.startsWith('INICIATIVAS!');
  if (range.endsWith('1:1')) return { values: [isMaster ? masterHeaders : requestHeaders] };
  if (range.endsWith('2:A')) return { values: duplicate && isMaster ?
    [['CISAM-073'], ['CISAM-073']] : [[isMaster ? 'CISAM-073' : 'CAMBIO-0001']] };
  if (range.includes('!A2:')) return { values: [isMaster ? master : request] };
  throw new Error('Rango no previsto: ' + range);
};
const snapshot = context.cisamCommitteeReadSnapshotRest_({ caseId: 'CAMBIO-0001' });
assert.equal(snapshot.row[0], 'CAMBIO-0001');
assert.equal(snapshot.masterRow[0], 'CISAM-073');
assert.equal(snapshot.masterRow.length, masterHeaders.length);
duplicate = true;
assert.throws(() => context.cisamCommitteeReadSnapshotRest_({ caseId: 'CISAM-073' }),
  /debe existir una sola vez/);
console.log('Lectura REST por ID y rechazo de duplicados: correctos.');
