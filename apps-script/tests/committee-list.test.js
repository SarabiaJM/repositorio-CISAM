const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const directory = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'CommitteeDecisionPlans.gs',
  'CommitteeRestSnapshot.gs', 'CommitteeRestService.gs']
  .map(file => fs.readFileSync(path.join(directory, file), 'utf8')).join('\n');
const context = {};
vm.createContext(context);
vm.runInContext(source, context);
const headers = expression => JSON.parse(vm.runInContext('JSON.stringify(' + expression + ')', context));
const masterHeaders = headers('CISAM_CFG.MASTER_HEADERS');
const requestHeaders = headers('cisamRequestHeaders_()');
const master = Array(masterHeaders.length).fill('');
const request = Array(requestHeaders.length).fill('');
const set = (row, names, header, value) => { row[names.indexOf(header)] = value; };
set(master, masterHeaders, 'ID', 'CISAM-073');
set(master, masterHeaders, 'Estado', 'Archivada');
set(master, masterHeaders, 'Publicar', 'No');
set(master, masterHeaders, 'Universidad', 'Universidad ficticia');
set(master, masterHeaders, 'Nombre de la Actividad / Acción / Iniciativa', 'Actividad ficticia');
set(master, masterHeaders, 'Correo electrónico de contacto', 'privado@example.invalid');
set(request, requestHeaders, 'ID de solicitud', 'CAMBIO-0001');
set(request, requestHeaders, 'Estado de la solicitud', 'Pendiente');
set(request, requestHeaders, 'ID CISAM afectado', 'CISAM-073');
set(request, requestHeaders, 'Identificación completa de la iniciativa seleccionada', 'Actividad ficticia');
set(request, requestHeaders, 'Tipo de solicitud', 'Solicitar el archivo de una iniciativa');
let allowed = false;
let reads = 0;
context.cisamCommitteeDependencies_ = () => ({
  verifySource: () => 'book-fixture', hasEffectiveRead: () => allowed
});
context.cisamCommitteeValues_ = (_, range) => {
  reads++;
  if (range === 'INICIATIVAS!1:1') return [masterHeaders];
  if (range.startsWith('INICIATIVAS!A2:')) return [master];
  if (range === 'SOLICITUDES_CAMBIO!1:1') return [requestHeaders];
  if (range.startsWith('SOLICITUDES_CAMBIO!A2:')) return [request];
  throw new Error('Rango inesperado: ' + range);
};
assert.throws(() => context.cisamCommitteeList_('sin-acceso@example.org'), /Sin permiso/);
assert.equal(reads, 0);
allowed = true;
const result = context.cisamCommitteeList_('lectora@example.org');
assert.equal(result.ok, true);
assert.equal(result.cases.length, 2);
assert.equal(result.cases[0].id, 'CISAM-073');
assert.equal(result.cases[0].status, 'Archivada');
assert.equal(result.cases[1].id, 'CAMBIO-0001');
assert.equal(result.cases[1].status, 'Pendiente');
assert.equal(result.cases[1].type, 'Solicitud de archivo');
assert.equal(result.cases[1].university, 'Universidad ficticia');
assert.equal(JSON.stringify(result).includes('privado@example.invalid'), false);
console.log('Bandeja autorizada y proyección mínima: correctas.');
