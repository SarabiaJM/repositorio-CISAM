const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptDir = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'Config.gs', 'CommitteeDecisionPlans.gs', 'ReviewWorkflow.gs'].map((name) =>
  fs.readFileSync(path.join(scriptDir, name), 'utf8')
).join('\n');

function scenario(action, options = {}) {
  const headers = [
    'ID', 'Universidad', 'Vicerrectorado/Unidad Funcional Dependiente',
    'Denominación Unidad Técnica, Gestora o Administrativa', 'Correo electrónico de contacto',
    'Teléfono de contacto', 'Nombre de la Actividad / Acción / Iniciativa',
    'Descripción de la Actividad / Acción / Iniciativa (máx. 250 palabras)',
    'Dirección Web / URL Específica', 'Ámbito de Actuación', 'Tipo de Actividad',
    'Temporalidad', 'Financiación', 'Coste de la actuación', 'Población destinataria',
    'Espacio de realización', "Nom de l'activitat / acció / iniciativa [VA]",
    "Descripció de l'Activitat / Acció / Iniciativa [VA]", 'Adreça web / URL específica [VA]',
    'Estado', 'Publicar', 'Fecha_alta', 'Fecha_última_revisión',
    'Responsable_revisión', 'Observaciones_revisión',
    'Vicerectorat / Unitat Funcional Dependent [VA]',
    'Denominació de la Unitat Tècnica, Gestora o Administrativa [VA]'
  ];
  const row = Array(headers.length).fill('');
  const set = (header, value) => { row[headers.indexOf(header)] = value; };
  set('ID', 'CISAM-073');
  set('Universidad', 'Universidad de prueba');
  set('Nombre de la Actividad / Acción / Iniciativa', 'Actividad de prueba');
  set('Estado', options.status || 'Pendiente');
  set('Publicar', options.publish || 'No');
  set('Observaciones_revisión', options.previousNotes || '');
  const writes = [];
  const alerts = [];
  const selectorArgs = [];
  let locked = false;
  const ui = {
    Button: { YES: 'YES', OK: 'OK' },
    ButtonSet: { YES_NO: 'YES_NO', OK_CANCEL: 'OK_CANCEL', OK: 'OK' },
    alert(...args) {
      alerts.push(args);
      return args.length === 3 ? 'YES' : 'OK';
    },
    prompt() {
      if (options.changeDuringPrompt) set('Estado', 'Archivada');
      if (options.changePublicDataDuringPrompt) set('Descripción de la Actividad / Acción / Iniciativa (máx. 250 palabras)', 'Texto nuevo');
      return { getSelectedButton: () => 'OK', getResponseText: () => options.notes || '' };
    }
  };
  const sheet = {
    getName: () => 'INICIATIVAS',
    getSheetId: () => 42,
    getActiveRange: () => ({ getRow: () => 2 }),
    getLastColumn: () => headers.length,
    getRange(rowNumber) {
      return { getDisplayValues: () => [rowNumber === 1 ? headers : row.slice()] };
    }
  };
  const control = options.writerMode ? { getRange: () => ({ getDisplayValues: () =>
    [['Clave', 'Valor'], ['ESCRITURA', options.writerMode]] }) } : null;
  const spreadsheet = {
    getId: () => 'spreadsheet-test',
    getActiveSheet: () => sheet,
    getSheetByName: (name) => name === 'INICIATIVAS' ? sheet :
      name === 'CONTROL_COMITE' ? control : null
  };
  const context = {
    SpreadsheetApp: { getUi: () => ui, getActiveSpreadsheet: () => spreadsheet },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key) =>
      key === 'CISAM_CONTROL_REQUIRED' ? (options.controlRequired ? 'true' : null) : 'spreadsheet-test' }) },
    LockService: { getScriptLock: () => ({
      waitLock: () => { locked = true; },
      hasLock: () => locked,
      releaseLock: () => { locked = false; }
    }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'revisora@example.org' }) },
    Utilities: { formatDate: () => '2026-10-01 12:00:00' }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  context.cisamFindMasterRowById_ = () => 2;
  context.cisamSpreadsheet_ = () => spreadsheet;
  context.cisamBatchUpdate_ = (_, requests) => {
    assert.equal(locked, true, 'la escritura debe estar protegida por el bloqueo');
    writes.push(...requests);
  };
  context.actualizarSelectorIniciativas = (resolved) => { selectorArgs.push(resolved); };
  let error;
  try { context[action](); } catch (caught) { error = caught; }
  const changedCells = Object.fromEntries(writes.map(({ updateCells }) => [
    headers[updateCells.range.startColumnIndex],
    updateCells.rows[0].values[0].userEnteredValue.stringValue
  ]));
  return { error, changedCells, alerts, locked, selectorArgs };
}

const approved = scenario('aprobarYPublicarIniciativaSeleccionada');
assert.equal(approved.error, undefined);
assert.equal(approved.changedCells.Estado, 'Aprobada');
assert.equal(approved.changedCells.Publicar, 'Sí');
assert.equal(approved.changedCells.Responsable_revisión, 'revisora@example.org');
assert.equal(approved.selectorArgs[0].status, 'Aprobada');
assert.equal(approved.selectorArgs[0].publish, 'Sí');
assert.equal(approved.locked, false);

const menuMode = scenario('aprobarYPublicarIniciativaSeleccionada', { writerMode: 'MENU' });
assert.equal(menuMode.error, undefined);
const interfaceMode = scenario('aprobarYPublicarIniciativaSeleccionada', { writerMode: 'INTERFAZ' });
assert.match(interfaceMode.error.message, /menú de respaldo no está activo/);
assert.deepEqual(interfaceMode.changedCells, {});
const transitionMode = scenario('aprobarYPublicarIniciativaSeleccionada', { writerMode: 'TRANSICION' });
assert.match(transitionMode.error.message, /menú de respaldo no está activo/);
assert.deepEqual(transitionMode.changedCells, {});
const missingRequiredControl = scenario('aprobarYPublicarIniciativaSeleccionada', { controlRequired: true });
assert.match(missingRequiredControl.error.message, /control de modo obligatorio/);
assert.deepEqual(missingRequiredControl.changedCells, {});

const archived = scenario('archivarIniciativaSeleccionada', { notes: 'Duplicada' });
assert.equal(archived.error, undefined);
assert.equal(archived.changedCells.Estado, 'Archivada');
assert.equal(archived.changedCells.Publicar, 'No');
assert.match(archived.changedCells.Observaciones_revisión, /Archivo — Duplicada/);

const withdrawn = scenario('archivarIniciativaSeleccionada', {
  status: 'Aprobada', publish: 'Sí', notes: 'La universidad solicita retirarla', previousNotes: 'Aprobación previa'
});
assert.equal(withdrawn.error, undefined);
assert.equal(withdrawn.changedCells.Estado, 'Archivada');
assert.equal(withdrawn.changedCells.Publicar, 'No');
assert.equal(withdrawn.selectorArgs[0].id, 'CISAM-073');
assert.equal(withdrawn.selectorArgs[0].status, 'Archivada');
assert.match(withdrawn.changedCells.Observaciones_revisión, /^Aprobación previa\n/);
assert.match(withdrawn.changedCells.Observaciones_revisión, /Archivo — La universidad solicita retirarla/);
assert.match(withdrawn.alerts[0][1], /dejará de aparecer en la web/);

const withoutReason = scenario('archivarIniciativaSeleccionada');
assert.match(withoutReason.error.message, /motivo del archivo es obligatorio/);
assert.deepEqual(withoutReason.changedCells, {});

const resumed = scenario('aprobarYPublicarIniciativaSeleccionada', {
  status: 'Archivada', publish: 'No', notes: 'Actividad reanudada', previousNotes: 'Archivo — Pausa temporal'
});
assert.equal(resumed.error, undefined);
assert.equal(resumed.changedCells.Estado, 'Aprobada');
assert.equal(resumed.changedCells.Publicar, 'Sí');
assert.equal(resumed.selectorArgs[0].status, 'Aprobada');
assert.equal(resumed.selectorArgs[0].publish, 'Sí');
assert.match(resumed.changedCells.Observaciones_revisión, /^Archivo — Pausa temporal\n/);
assert.match(resumed.changedCells.Observaciones_revisión, /Aprobación — Actividad reanudada/);

const resolved = scenario('aprobarYPublicarIniciativaSeleccionada', { status: 'Aprobada' });
assert.match(resolved.error.message, /Para aprobar, la iniciativa debe estar Pendiente\/No o Archivada\/No/);
assert.deepEqual(resolved.changedCells, {});

const inconsistent = scenario('archivarIniciativaSeleccionada', { status: 'Aprobada', publish: 'No', notes: 'Prueba' });
assert.match(inconsistent.error.message, /Aprobada\/Sí/);
assert.deepEqual(inconsistent.changedCells, {});

const stale = scenario('aprobarYPublicarIniciativaSeleccionada', { changeDuringPrompt: true });
assert.match(stale.error.message, /ha cambiado durante la revisión/);
assert.deepEqual(stale.changedCells, {});

const edited = scenario('aprobarYPublicarIniciativaSeleccionada', { changePublicDataDuringPrompt: true });
assert.match(edited.error.message, /ha cambiado durante la revisión/);
assert.deepEqual(edited.changedCells, {});

console.log('Revisión de iniciativas: 9 casos correctos.');
