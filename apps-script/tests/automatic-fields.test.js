const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = {};
vm.createContext(context);
for (const file of ['CisamSchema.gs', 'Config.gs', 'FormSubmit.gs', 'CommitteeDecisionPlans.gs']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
}
const defs = vm.runInContext('CISAM_FIELD_DEFS', context);
const config = vm.runInContext('CISAM_CFG', context);
const answers = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) =>
  [context.normalizeCisamTitle_(key), value]));
const detect = (data, automatic) => Array.from(context.cisamDetectChangeFields_(answers(data), automatic));
const mod = (index) => config.FORM.MOD_PREFIX + defs[index].formTitle;
test('detecta texto y multirrespuesta, omite vacío y espacios', () => {
  assert.deepEqual(detect({ [mod(0)]: 'Centro', [mod(1)]: '', [mod(2)]: '  ',
    [mod(3)]: ['Uno', 'Dos'] }, true), [defs[0].header, defs[3].header]);
});
test('detecta eliminación explícita y no añade campos administrativos', () => {
  assert.deepEqual(detect({ [mod(0)]: '[ELIMINAR]', 'MOD — Estado': 'Aprobada' }, true), [defs[0].header]);
});
test('ignora selección residual en respuestas nuevas', () => {
  assert.deepEqual(detect({ 'Campos que desea modificar': [defs[0].header], [mod(1)]: 'Nuevo' }, true), [defs[1].header]);
});
test('conserva selección histórica aunque haya otras propuestas', () => {
  assert.deepEqual(detect({ 'Campos que desea modificar': [defs[0].header], [mod(1)]: 'No aplicar' }, false), [defs[0].header]);
});
test('solicitud sin propuestas no tiene campos aplicables', () => {
  assert.deepEqual(detect({ [mod(0)]: '  ', [mod(1)]: [] }, true), []);
});
test('sigue bloqueando eliminación combinada', () => {
  assert.throws(() => context.cisamValidateDeleteProposal_('[ELIMINAR] | Uno'), /No combine/);
});
