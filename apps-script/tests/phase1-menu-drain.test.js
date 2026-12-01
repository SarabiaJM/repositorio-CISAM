const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../probes/Phase1MenuRelayFixture.gs'), 'utf8');
let mode = 'TRANSICION';
let locked = false;
const book = {
  getId: () => '1pBvjUP_1Vd8ol44UBHf3DAfJlKn9x-3ruFoyXoTGKoc',
  getSheetByName: () => ({ getRange: () => ({ getDisplayValues: () => [
    ['Clave', 'Valor'], ['ESCRITURA', mode]
  ] }) })
};
const context = {
  SpreadsheetApp: { getActiveSpreadsheet: () => book },
  LockService: { getScriptLock: () => ({
    waitLock: () => { locked = true; },
    hasLock: () => locked,
    releaseLock: () => { locked = false; }
  }) },
  console: { log: () => {} }
};
vm.createContext(context);
vm.runInContext(source, context);
const result = JSON.parse(JSON.stringify(context.phase1MenuDrainProbe()));
assert.deepEqual(result, { mode: 'TRANSICION', menuDrained: true });
assert.equal(locked, false);
mode = 'INTERFAZ';
assert.throws(() => context.phase1MenuDrainProbe(), /TRANSICION/);
assert.equal(locked, false);
console.log('Drenaje del menú ficticio: correcto.');
