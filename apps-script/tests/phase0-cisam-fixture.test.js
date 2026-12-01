const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scripts = path.resolve(__dirname, '..');
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(scripts, 'CisamSchema.gs'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(scripts, 'probes', 'Phase0CisamFixture.gs'), 'utf8'), context);

const actual = JSON.parse(vm.runInContext('JSON.stringify(phase0FixtureSpecification_())', context));
const expected = JSON.parse(vm.runInContext(`JSON.stringify({
  INICIATIVAS: CISAM_CFG.MASTER_HEADERS,
  SOLICITUDES_CAMBIO: cisamRequestHeaders_().slice(0, -1),
  HISTORIAL_CAMBIOS: CISAM_CFG.HISTORY_HEADERS,
  REGISTRO_PROCESAMIENTO: CISAM_CFG.PROCESSING_HEADERS
})`, context));

assert.deepEqual(Object.fromEntries(actual.map(({ name, headers }) => [name, headers])), expected);
assert.deepEqual(actual.map(({ name, rows }) => [name, rows.length]), [
  ['INICIATIVAS', 2], ['SOLICITUDES_CAMBIO', 1],
  ['HISTORIAL_CAMBIOS', 0], ['REGISTRO_PROCESAMIENTO', 0]
]);
const master = actual[0];
const masterState = master.headers.indexOf('Estado');
const masterPublish = master.headers.indexOf('Publicar');
assert.deepEqual(master.rows.map((row) => [row[masterState], row[masterPublish]]), [
  ['Pendiente', 'No'], ['Aprobada', 'Sí']
]);
const request = actual[1];
const unitVaHeaders = [
  'Vicerectorat / Unitat Funcional Dependent [VA]',
  'Denominació de la Unitat Tècnica, Gestora o Administrativa [VA]'
];
unitVaHeaders.forEach((header) => {
  assert.equal(master.headers.filter((name) => name === header).length, 1);
  assert.equal(request.headers.filter((name) => name === 'Propuesta — ' + header).length, 1);
  // Son campos opcionales: la plantilla puede dejarlos vacíos.
  master.rows.forEach((row) => assert.equal(row[master.headers.indexOf(header)], ''));
  assert.equal(request.rows[0][request.headers.indexOf('Propuesta — ' + header)], '');
});
actual.forEach(({ headers, rows }) => {
  rows.forEach((row) => assert.equal(row.length, headers.length));
});
assert.equal(request.rows[0][request.headers.indexOf('Estado de la solicitud')], 'Pendiente');
assert.equal(request.rows[0][request.headers.indexOf('ID CISAM afectado')], master.rows[1][0]);
assert.equal(vm.runInContext('phase0FixtureColumn_(31)', context), 'AE');
assert.doesNotMatch(JSON.stringify(actual), /@umh\.es|@gmail\.com/);
