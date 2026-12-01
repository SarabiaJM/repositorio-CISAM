/** Proyecto vinculado EXCLUSIVAMENTE a la copia ficticia de fase 1. */
const PHASE1_RELAY_BOOK_ID = '1pBvjUP_1Vd8ol44UBHf3DAfJlKn9x-3ruFoyXoTGKoc';
const PHASE1_RELAY_TAB = 'PRUEBA_RELEVO_MENU';
const CISAM_WRITER_CONTROL_SHEET = 'CONTROL_COMITE';
const CISAM_WRITER_CONTROL_REQUIRED_PROPERTY = 'CISAM_CONTROL_REQUIRED';

function cisamWriterModeFromRows_(rows) {
  if (!Array.isArray(rows) || rows.length < 2 ||
      !Array.isArray(rows[0]) || rows[0][0] !== 'Clave' || rows[0][1] !== 'Valor' ||
      !Array.isArray(rows[1]) || rows[1][0] !== 'ESCRITURA' ||
      ['MENU', 'INTERFAZ', 'TRANSICION'].indexOf(rows[1][1]) === -1) {
    throw new Error('El control de modo del comité falta o no es válido.');
  }
  return rows[1][1];
}

/** Copia exacta de la compuerta del menú; el ensayo solo escribe en PHASE1_RELAY_TAB. */
function cisamRequireMenuWriteMode_(spreadsheet) {
  const control = spreadsheet.getSheetByName(CISAM_WRITER_CONTROL_SHEET);
  if (!control) {
    if (PropertiesService.getScriptProperties().getProperty(CISAM_WRITER_CONTROL_REQUIRED_PROPERTY) === 'true') {
      throw new Error('Falta el control de modo obligatorio del comité.');
    }
    return;
  }
  const mode = cisamWriterModeFromRows_(control.getRange(1, 1, 2, 2).getDisplayValues());
  if (mode !== 'MENU') throw new Error('El menú de respaldo no está activo. Modo actual: ' + mode + '.');
}

function phase1RelayBook_() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book || book.getId() !== PHASE1_RELAY_BOOK_ID) {
    throw new Error('Este ensayo solo puede ejecutarse en la copia ficticia prevista.');
  }
  return book;
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('CISAM · ensayo de relevo')
    .addItem('Registrar señal ficticia', 'phase1MenuWriteProbe').addToUi();
}

function phase1MenuModeProbe() {
  const book = phase1RelayBook_();
  const mode = cisamWriterModeFromRows_(book.getSheetByName(CISAM_WRITER_CONTROL_SHEET)
    .getRange(1, 1, 2, 2).getDisplayValues());
  const sheet = book.getSheetByName(PHASE1_RELAY_TAB);
  const result = { mode: mode, signals: sheet ? Math.max(0, sheet.getLastRow() - 1) : 0 };
  console.log(JSON.stringify(result));
  return result;
}

/** Espera a las escrituras anteriores del menú y confirma que sigue cerrado. */
function phase1MenuDrainProbe() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const book = phase1RelayBook_();
    const mode = cisamWriterModeFromRows_(book.getSheetByName(CISAM_WRITER_CONTROL_SHEET)
      .getRange(1, 1, 2, 2).getDisplayValues());
    if (mode !== 'TRANSICION') throw new Error('El drenaje exige el modo TRANSICION.');
    const result = { mode: mode, menuDrained: true };
    console.log(JSON.stringify(result));
    return result;
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

/** Señal confinada a una pestaña de prueba; compuerta y escritura bajo el mismo lock. */
function phase1MenuWriteProbe() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const book = phase1RelayBook_();
    cisamRequireMenuWriteMode_(book);
    let sheet = book.getSheetByName(PHASE1_RELAY_TAB);
    if (!sheet) {
      sheet = book.insertSheet(PHASE1_RELAY_TAB);
      sheet.getRange(1, 1, 1, 2).setValues([['ID de señal', 'Modo']]);
    }
    const id = Utilities.getUuid();
    sheet.appendRow([id, 'MENU']);
    const result = { applied: true, id: id, mode: 'MENU' };
    console.log(JSON.stringify(result));
    return result;
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
