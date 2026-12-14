const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = { FormApp: { ItemType: { LIST: 'LIST', CHECKBOX: 'CHECKBOX', MULTIPLE_CHOICE: 'MULTIPLE_CHOICE', TEXT: 'TEXT', PARAGRAPH_TEXT: 'PARAGRAPH_TEXT' }, createCheckboxValidation: () => ({ requireSelectAtMost: () => ({ build: () => 'max2' }) }) } };
vm.createContext(context);
for (const file of ['CisamSchema.gs', 'Setup.gs', 'CommitteeDecisionPlans.gs']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);

for (const type of ['LIST', 'CHECKBOX', 'MULTIPLE_CHOICE', 'TEXT', 'PARAGRAPH_TEXT']) {
  test(`sincroniza ${type}, opcional e idempotente, sin modificar original`, () => {
    let required = true, help = '', other = true, writes = 0, choices = ['antigua'];
    const original = { getType: () => type, getChoices: () => ['Uno', 'Dos'].map(value => ({ getValue: () => value })) };
    original.asListItem = original.asCheckboxItem = original.asMultipleChoiceItem = () => original;
    const item = { getType: () => type, isRequired: () => required, setRequired: value => { required = value; }, getHelpText: () => help, setHelpText: value => { help = value; }, getChoices: () => choices.map(value => ({ getValue: () => value })), setChoiceValues: value => { choices = [...value]; writes++; }, showOtherOption: value => { other = value; }, setValidation() {} };
    context.cisamSyncModificationQuestion_(original, item, { header: 'Campo' });
    context.cisamSyncModificationQuestion_(original, item, { header: 'Campo' });
    assert.equal(required, false);
    if (!type.includes('TEXT')) { assert.deepEqual(choices, ['Uno', 'Dos', '[ELIMINAR]']); assert.equal(writes, 1); assert.equal(other, false); }
    assert.deepEqual(original.getChoices().map(choice => choice.getValue()), ['Uno', 'Dos']);
  });
}
test('rechaza borrado mezclado y conserva borrado explícito, vacío y multirrespuesta', () => {
  assert.throws(() => context.cisamValidateDeleteProposal_('[ELIMINAR] | Uno'), /No combine/);
  assert.throws(() => context.cisamValidateDeleteProposal_(['Uno', '[ELIMINAR]']), /No combine/);
  for (const value of ['', '[ELIMINAR]', ['[ELIMINAR]'], 'Uno | Dos']) assert.doesNotThrow(() => context.cisamValidateDeleteProposal_(value));
});
test('bloquea cambio de tipo sin recrear preguntas', () => {
  assert.throws(() => context.cisamSyncModificationQuestion_({ getType: () => 'CHECKBOX' }, { getType: () => 'TEXT' }, { header: 'Ámbito' }), /sin eliminar/);
});
