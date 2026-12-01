/** Servicios del menú de ensayo. Solo puede operar sobre la copia ficticia. */
const PHASE1_FULL_MENU_BOOK = '1pBvjUP_1Vd8ol44UBHf3DAfJlKn9x-3ruFoyXoTGKoc';
const PHASE1_FULL_MENU_REQUEST = 'CAMBIO-910004';
const PHASE1_FULL_MENU_INITIATIVE = 'CISAM-910001';
const PHASE1_FULL_MENU_FIELD = 'Descripción de la Actividad / Acción / Iniciativa (máx. 250 palabras)';
const PHASE1_FULL_MENU_PROPOSAL = 'Descripción ficticia aprobada desde el menú tras el relevo.';

function cisamSpreadsheet_() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book || book.getId() !== PHASE1_FULL_MENU_BOOK) {
    throw new Error('Este menú solo funciona en la copia ficticia de fase 1.');
  }
  if (!book.getSheetByName(CISAM_WRITER_CONTROL_SHEET)) {
    throw new Error('Falta el control de modo de la copia.');
  }
  return book;
}

/** Adaptador exclusivo de la copia, con reversión ante errores capturados. */
function cisamBatchUpdate_(spreadsheetId, requests) {
  const book = cisamSpreadsheet_();
  if (spreadsheetId !== book.getId()) throw new Error('Libro de prueba incorrecto.');
  const allowed = [CISAM_CFG.SHEETS.MASTER, CISAM_CFG.SHEETS.REQUESTS, CISAM_CFG.SHEETS.HISTORY];
  const sheets = new Map(allowed.map(function (name) {
    const sheet = book.getSheetByName(name);
    if (!sheet) throw new Error('Falta la hoja de prueba ' + name + '.');
    return [sheet.getSheetId(), sheet];
  }));
  const writes = requests.map(function (request) {
    const update = request.updateCells;
    if (!update || update.fields !== 'userEnteredValue' || update.rows.length !== 1) {
      throw new Error('Escritura no admitida en la copia.');
    }
    const box = update.range;
    const sheet = sheets.get(box.sheetId);
    if (!sheet) throw new Error('Hoja fuera del ensayo.');
    const row = update.rows[0].values;
    const range = sheet.getRange(box.startRowIndex + 1, box.startColumnIndex + 1, 1, row.length);
    if (range.getFormulas()[0].some(Boolean)) throw new Error('La copia contiene una fórmula en el destino.');
    const previous = range.getValues()[0];
    return { range: range, previous: previous, values: row.map(function (cell) {
      const value = cell.userEnteredValue && cell.userEnteredValue.stringValue;
      if (typeof value !== 'string') throw new Error('El ensayo solo admite texto.');
      return value;
    }) };
  });
  const attempted = [];
  try {
    writes.forEach(function (write) {
      attempted.push(write);
      phase1FullMenuWriteText_(write.range, write.values);
    });
    SpreadsheetApp.flush();
  } catch (error) {
    try {
      attempted.reverse().forEach(function (write) {
        phase1FullMenuWriteText_(write.range, write.previous);
      });
      SpreadsheetApp.flush();
    } catch (restoreError) {
      throw new Error('Revise las filas de la copia. No se pudo confirmar su restauración: ' + restoreError.message);
    }
    throw error;
  }
}

function phase1FullMenuWriteText_(range, values) {
  values.forEach(function (value, index) {
    const cell = range.getCell(1, index + 1);
    if (value === '') cell.clearContent();
    else if (typeof value === 'string') {
      cell.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(value).build());
    } else cell.setValue(value);
  });
}

/** Proyección de los selectores en la copia, sin acceso a Forms. */
function actualizarSelectorIniciativas() {
  const book = cisamSpreadsheet_();
  const master = book.getSheetByName(CISAM_CFG.SHEETS.MASTER);
  const map = cisamHeaderMap_(master, CISAM_CFG.MASTER_HEADERS);
  const rows = master.getDataRange().getDisplayValues().slice(1);
  const options = rows.filter(function (row) {
    return /^CISAM-\d+$/.test(row[map.column('ID') - 1]) &&
      row[map.column('Estado') - 1] === CISAM_CFG.VALUES.APPROVED &&
      row[map.column('Publicar') - 1] === CISAM_CFG.VALUES.YES;
  }).map(function (row) {
    return ['ID', 'Nombre de la Actividad / Acción / Iniciativa', 'Universidad'].map(function (header) {
      return row[map.column(header) - 1];
    }).join(' — ');
  }).sort(function (left, right) {
    return left.localeCompare(right, 'es', { numeric: true });
  });
  const preview = book.getSheetByName('SELECTOR_FICTICIO') || book.insertSheet('SELECTOR_FICTICIO');
  preview.getDataRange().clearContent();
  preview.getRange(1, 1).setValue('Opciones del selector en la copia ficticia');
  options.forEach(function (option, index) {
    phase1FullMenuWriteText_(preview.getRange(index + 2, 1), [option]);
  });
  return { count: options.length, options: options };
}

function comprobarConfiguracion() {
  const book = cisamSpreadsheet_();
  const mode = phase1FullMenuMode_(book);
  [[CISAM_CFG.SHEETS.MASTER, CISAM_CFG.MASTER_HEADERS],
    [CISAM_CFG.SHEETS.REQUESTS, cisamRequestHeaders_()],
    [CISAM_CFG.SHEETS.HISTORY, CISAM_CFG.HISTORY_HEADERS]].forEach(function (entry) {
    cisamHeaderMap_(book.getSheetByName(entry[0]), entry[1]);
  });
  SpreadsheetApp.getUi().alert('Esquema de la copia verificado. Modo actual: ' + mode + '.');
}

function phase1FullMenuMode_(book) {
  return cisamWriterModeFromRows_(book.getSheetByName(CISAM_WRITER_CONTROL_SHEET)
    .getRange(1, 1, 2, 2).getDisplayValues());
}

function cerrarResolucionesParaRelevoFicticio() {
  phase1FullMenuSetMode_('INTERFAZ', 'TRANSICION');
}

function habilitarMenuTrasDrenajeFicticio() {
  phase1FullMenuSetMode_('TRANSICION', 'MENU');
}

function devolverControlAInterfazFicticia() {
  const book = cisamSpreadsheet_();
  if (phase1FullMenuMode_(book) === 'MENU') phase1FullMenuSetMode_('MENU', 'TRANSICION');
  phase1FullMenuSetMode_('TRANSICION', 'INTERFAZ');
}

function phase1FullMenuSetMode_(expected, next) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const book = cisamSpreadsheet_();
    if (phase1FullMenuMode_(book) !== expected) throw new Error('Se esperaba el modo ' + expected + '.');
    book.getSheetByName(CISAM_WRITER_CONTROL_SHEET).getRange('B2').setValue(next);
    SpreadsheetApp.flush();
    if (phase1FullMenuMode_(book) !== next) throw new Error('No se confirmó el cambio de modo.');
    console.log(JSON.stringify({ mode: next }));
  } finally {
    lock.releaseLock();
  }
}

/** Prepara solo este expediente y nunca lo devuelve a Pendiente. */
function prepararExpedienteRelevoFicticio() {
  const book = cisamSpreadsheet_();
  if (phase1FullMenuMode_(book) !== 'INTERFAZ') throw new Error('La preparación exige INTERFAZ.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const master = book.getSheetByName(CISAM_CFG.SHEETS.MASTER);
    const masterMap = cisamHeaderMap_(master, CISAM_CFG.MASTER_HEADERS);
    cisamFindMasterRowById_(master, masterMap, PHASE1_FULL_MENU_INITIATIVE);
    const sheet = book.getSheetByName(CISAM_CFG.SHEETS.REQUESTS);
    const map = cisamHeaderMap_(sheet, cisamRequestHeaders_());
    const existing = sheet.getDataRange().getDisplayValues().slice(1).filter(function (row) {
      return row[map.column('ID de solicitud') - 1] === PHASE1_FULL_MENU_REQUEST;
    });
    if (existing.length > 1) throw new Error('Expediente de ensayo duplicado.');
    if (!existing.length) {
      const row = Array(sheet.getLastColumn()).fill('');
      const fields = { 'ID de solicitud': PHASE1_FULL_MENU_REQUEST,
        'ID CISAM afectado': PHASE1_FULL_MENU_INITIATIVE,
        'Tipo de solicitud': CISAM_CFG.VALUES.REQUEST_CHANGE,
        'Estado de la solicitud': CISAM_CFG.VALUES.PENDING,
        'Justificación': 'Ensayo ficticio del menú tras el relevo.',
        'Campos que desea modificar': PHASE1_FULL_MENU_FIELD };
      fields['Propuesta — ' + PHASE1_FULL_MENU_FIELD] = PHASE1_FULL_MENU_PROPOSAL;
      Object.keys(fields).forEach(function (header) { row[map.column(header) - 1] = fields[header]; });
      sheet.appendRow(row);
      SpreadsheetApp.flush();
    }
    console.log(JSON.stringify({ caseId: PHASE1_FULL_MENU_REQUEST,
      row: cisamFindRequestRowById_(sheet, map, PHASE1_FULL_MENU_REQUEST),
      proposed: PHASE1_FULL_MENU_PROPOSAL }));
  } finally {
    lock.releaseLock();
  }
}

/** Lee la decisión, la iniciativa y el historial del expediente de ensayo. */
function verificarExpedienteRelevoFicticio() {
  const book = cisamSpreadsheet_();
  const requests = book.getSheetByName(CISAM_CFG.SHEETS.REQUESTS);
  const requestMap = cisamHeaderMap_(requests, cisamRequestHeaders_());
  const requestRow = cisamFindRequestRowById_(requests, requestMap, PHASE1_FULL_MENU_REQUEST);
  const master = book.getSheetByName(CISAM_CFG.SHEETS.MASTER);
  const masterMap = cisamHeaderMap_(master, CISAM_CFG.MASTER_HEADERS);
  const masterRow = cisamFindMasterRowById_(master, masterMap, PHASE1_FULL_MENU_INITIATIVE);
  const history = book.getSheetByName(CISAM_CFG.SHEETS.HISTORY);
  const entries = history.getDataRange().getDisplayValues().slice(1).filter(function (row) {
    return row[1] === PHASE1_FULL_MENU_REQUEST;
  });
  const result = { caseId: PHASE1_FULL_MENU_REQUEST, mode: phase1FullMenuMode_(book),
    state: requests.getRange(requestRow, requestMap.column('Estado de la solicitud')).getDisplayValue(),
    description: master.getRange(masterRow, masterMap.column(PHASE1_FULL_MENU_FIELD)).getDisplayValue(),
    history: entries };
  console.log(JSON.stringify(result));
  return result;
}
