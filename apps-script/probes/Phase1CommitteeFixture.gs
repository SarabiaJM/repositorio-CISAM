/** Dos libros nuevos y ficticios: expedientes y registro privado del ensayo de fase 1. */
const PHASE1_COMMITTEE_SOURCE_TITLE = 'CISAM fase 1 - expedientes ficticios del comité';
const PHASE1_COMMITTEE_JOURNAL_TITLE = 'CISAM fase 1 - registro privado ficticio';
const PHASE1_COMMITTEE_OWNER = 'jsarabia@umh.es';

function phase1CommitteeFixtureSpec_() {
  const master = CISAM_CFG.MASTER_HEADERS;
  const request = cisamRequestHeaders_();
  const first = Array(master.length).fill('');
  const second = Array(master.length).fill('');
  const archiveTarget = Array(master.length).fill('');
  const approve = Array(request.length).fill('');
  const reject = Array(request.length).fill('');
  const archive = Array(request.length).fill('');
  function set(row, headers, name, value) { row[headers.indexOf(name)] = value; }
  [
    [first, 'CISAM-910001', 'Iniciativa pendiente ficticia', 'Pendiente', 'No'],
    [second, 'CISAM-910002', 'Iniciativa publicada ficticia', 'Aprobada', 'Sí'],
    [archiveTarget, 'CISAM-910003', 'Iniciativa publicada para solicitar archivo', 'Aprobada', 'Sí']
  ].forEach(function (item) {
    set(item[0], master, 'ID', item[1]);
    set(item[0], master, 'Universidad', 'Universidad Ficticia');
    set(item[0], master, 'Nombre de la Actividad / Acción / Iniciativa', item[2]);
    set(item[0], master, 'Estado', item[3]);
    set(item[0], master, 'Publicar', item[4]);
  });
  set(second, master, 'Dirección Web / URL Específica', 'https://example.invalid/anterior');
  [
    [approve, 'CAMBIO-910001', 'CISAM-910002'],
    [reject, 'CAMBIO-910002', 'CISAM-910001'],
    [archive, 'CAMBIO-910003', 'CISAM-910003']
  ].forEach(function (item) {
    set(item[0], request, 'ID de solicitud', item[1]);
    set(item[0], request, 'ID CISAM afectado', item[2]);
    set(item[0], request, 'Correo de la persona solicitante', 'solicitante@example.invalid');
    set(item[0], request, 'Estado de la solicitud', 'Pendiente');
  });
  set(approve, request, 'Campos que desea modificar', 'Universidad | Dirección Web / URL Específica');
  set(approve, request, 'Propuesta — Universidad', 'Universidad Ficticia Nueva');
  set(approve, request, 'Propuesta — Dirección Web / URL Específica', '[ELIMINAR]');
  set(reject, request, 'Campos que desea modificar', 'Universidad');
  set(reject, request, 'Propuesta — Universidad', 'Universidad no aplicada');
  set(archive, request, 'Tipo de solicitud', CISAM_CFG.VALUES.REQUEST_ARCHIVE);
  set(archive, request, 'Identificación completa de la iniciativa seleccionada',
    'CISAM-910003 — Iniciativa publicada para solicitar archivo — Universidad Ficticia');
  set(archive, request, 'Justificación', 'La actividad ficticia dejará de realizarse.');
  return [
    { name: CISAM_CFG.SHEETS.MASTER, headers: master, rows: [first, second, archiveTarget] },
    { name: CISAM_CFG.SHEETS.REQUESTS, headers: request, rows: [approve, reject, archive] },
    { name: CISAM_CFG.SHEETS.HISTORY, headers: CISAM_CFG.HISTORY_HEADERS, rows: [] },
    { name: CISAM_CFG.SHEETS.PROCESSING, headers: CISAM_CFG.PROCESSING_HEADERS, rows: [] }
  ];
}

/** Añade el nuevo caso a la copia existente sin reiniciar resoluciones anteriores. */
function phase1EnsureArchiveRequestFixture_(sourceId, spec) {
  [spec[0], spec[1]].forEach(function (item) {
    const firstTwo = item.rows.slice(0, 2).map(function (row) { return row[0]; });
    const newRow = item.rows[2];
    const ids = cisamCommitteeValues_(sourceId, item.name + '!A2:A')
      .map(function (row) { return cisamText_(row[0]).trim(); }).filter(Boolean);
    if (ids.length === 3 && ids[2] === newRow[0] &&
        ids[0] === firstTwo[0] && ids[1] === firstTwo[1]) return;
    if (ids.length !== 2 || ids[0] !== firstTwo[0] || ids[1] !== firstTwo[1]) {
      throw new Error('La copia contiene identificadores inesperados en ' + item.name + '.');
    }
    const range = item.name + '!A4:' + cisamCommitteeColumnLetter_(item.headers.length) + '4';
    if (cisamCommitteeValues_(sourceId, range).some(function (row) {
      return row.some(function (value) { return cisamText_(value).trim(); });
    })) throw new Error('La fila 4 de ' + item.name + ' no está vacía.');
    phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(sourceId) +
      '/values/' + encodeURIComponent(range) + '?valueInputOption=RAW',
      { range: range, majorDimension: 'ROWS', values: [newRow] });
  });
}

/** Añade el control a una copia existente sin reiniciar sus expedientes. */
function phase1EnsureWriterControl_(sourceId) {
  const metadata = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(sourceId) +
    '?fields=sheets(properties(title))');
  const sheets = metadata.sheets || [];
  if (!sheets.some(function (sheet) {
    return sheet.properties && sheet.properties.title === CISAM_WRITER_CONTROL_SHEET;
  })) {
    phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(sourceId) + ':batchUpdate',
      { requests: [{ addSheet: { properties: { title: CISAM_WRITER_CONTROL_SHEET,
        gridProperties: { rowCount: 20, columnCount: 2, frozenRowCount: 1 } } } }] });
  }
  const range = CISAM_WRITER_CONTROL_SHEET + '!A1:B2';
  const rows = cisamCommitteeValues_(sourceId, range);
  if (!rows.length) {
    phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(sourceId) +
      '/values/' + encodeURIComponent(range) + '?valueInputOption=RAW',
      { range: range, majorDimension: 'ROWS',
        values: [['Clave', 'Valor'], ['ESCRITURA', 'INTERFAZ']] });
  }
  cisamWriterModeFromRows_(cisamCommitteeValues_(sourceId, range));
}

/** Amplía el esquema anterior exacto en la copia sin modificar expedientes. */
function phase1EnsureArchiveRequestTypeHeader_(sourceId) {
  const old = cisamRequestHeaders_().slice(0, -1);
  const current = cisamCommitteeValues_(sourceId, CISAM_CFG.SHEETS.REQUESTS + '!1:1');
  const headers = current[0] || [];
  if (headers.length === old.length && old.every(function (header, index) {
    return headers[index] === header;
  })) {
    const metadata = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(sourceId) +
      '?fields=sheets(properties(title,sheetId,gridProperties(columnCount)))');
    const requestSheet = (metadata.sheets || []).filter(function (sheet) {
      return sheet.properties && sheet.properties.title === CISAM_CFG.SHEETS.REQUESTS;
    })[0];
    if (!requestSheet || !Number.isInteger(requestSheet.properties.sheetId)) {
      throw new Error('No se pudo comprobar la pestaña de solicitudes antes de ampliar el esquema.');
    }
    const columnCount = requestSheet.properties.gridProperties.columnCount;
    if (columnCount < old.length + 1) {
      phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(sourceId) + ':batchUpdate',
        { requests: [{ appendDimension: { sheetId: requestSheet.properties.sheetId,
          dimension: 'COLUMNS', length: old.length + 1 - columnCount } }] });
    }
    const column = cisamCommitteeColumnLetter_(old.length + 1);
    const range = CISAM_CFG.SHEETS.REQUESTS + '!' + column + '1';
    phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(sourceId) +
      '/values/' + encodeURIComponent(range) + '?valueInputOption=RAW',
      { range: range, majorDimension: 'ROWS', values: [['Tipo de solicitud']] });
  }
}

/** Diagnóstico de solo lectura para comprobar el modo desde Apps Script. */
function phase1CheckWriteMode() {
  cisamCommitteeRequireInterfaceMode_(cisamCommitteeVerifySource_());
  console.log('Modo INTERFAZ confirmado en la copia ficticia.');
}

/** El bloqueo espera a las escrituras previas del backend; se ejecuta solo en TRANSICION. */
function phase1BackendDrainAndAudit() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sourceId = cisamCommitteeVerifySource_();
    const mode = cisamWriterModeFromRows_(cisamCommitteeValues_(sourceId,
      CISAM_WRITER_CONTROL_SHEET + '!A1:B2'));
    if (mode !== 'TRANSICION') throw new Error('El drenaje exige el modo TRANSICION.');
    cisamCommitteeVerifyJournal_();
    const seen = {};
    const operations = cisamCommitteeJournalRows_().map(function (row) {
      const record = {};
      CISAM_COMMITTEE_JOURNAL_HEADERS.forEach(function (header, index) {
        record[header] = cisamText_(row[index]);
      });
      if (seen[record.operationId]) throw new Error('Identificador de operación duplicado.');
      seen[record.operationId] = true;
      const status = cisamCommitteeOperationStatusUnlocked_(record,
        cisamCommitteeReadSnapshotRest_);
      return { operationId: record.operationId, caseId: record.caseId, state: status.state };
    });
    const result = { mode: mode, operations: operations,
      allApplied: operations.every(function (item) { return item.state === 'applied'; }) };
    console.log(JSON.stringify(result));
    return result;
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

/** Ejecutar una vez como propietaria; si se repite, verifica y no reinicia expedientes resueltos. */
function phase1PrepareCommitteeFixture() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const spec = phase1CommitteeFixtureSpec_();
    let sourceId = props.getProperty(CISAM_COMMITTEE_SOURCE_PROPERTY);
    if (!sourceId) {
      const created = phase0SheetsRequest_('post', '/spreadsheets', {
        properties: { title: PHASE1_COMMITTEE_SOURCE_TITLE },
        sheets: spec.map(function (item) { return { properties: {
          title: item.name, gridProperties: {
            rowCount: 100, columnCount: item.headers.length, frozenRowCount: 1
          }
        } }; })
      });
      sourceId = created.spreadsheetId;
      if (!sourceId || created.properties.title !== PHASE1_COMMITTEE_SOURCE_TITLE) {
        throw new Error('No se pudo verificar la creación de la copia ficticia.');
      }
      props.setProperty(CISAM_COMMITTEE_SOURCE_PROPERTY, sourceId);
      props.setProperty(CISAM_COMMITTEE_SOURCE_TITLE_PROPERTY, PHASE1_COMMITTEE_SOURCE_TITLE);
      props.setProperty(CISAM_COMMITTEE_SOURCE_OWNER_PROPERTY, PHASE1_COMMITTEE_OWNER);
    }
    cisamCommitteeVerifySource_();
    phase1EnsureArchiveRequestTypeHeader_(sourceId);
    spec.forEach(function (item) {
      const range = item.name + '!A1:' + cisamCommitteeColumnLetter_(item.headers.length) +
        (item.rows.length + 1);
      const current = cisamCommitteeValues_(sourceId, range);
      if (!current.length) phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(sourceId) +
        '/values/' + encodeURIComponent(range) + '?valueInputOption=RAW',
        { range: range, majorDimension: 'ROWS', values: [item.headers].concat(item.rows) });
      const headers = cisamCommitteeValues_(sourceId, item.name + '!1:1')[0] || [];
      if (headers.length !== item.headers.length || item.headers.some(function (header, index) {
        return headers[index] !== header;
      })) throw new Error('Encabezados inesperados en ' + item.name + '.');
    });
    phase1EnsureArchiveRequestFixture_(sourceId, spec);
    phase1EnsureWriterControl_(sourceId);
    let journalId = props.getProperty(CISAM_COMMITTEE_JOURNAL_PROPERTY);
    if (!journalId) {
      const created = phase0SheetsRequest_('post', '/spreadsheets', {
        properties: { title: PHASE1_COMMITTEE_JOURNAL_TITLE },
        sheets: [{ properties: { title: CISAM_COMMITTEE_JOURNAL_SHEET,
          gridProperties: { rowCount: 100, columnCount: CISAM_COMMITTEE_JOURNAL_HEADERS.length,
            frozenRowCount: 1 } } }]
      });
      journalId = created.spreadsheetId;
      if (!journalId || created.properties.title !== PHASE1_COMMITTEE_JOURNAL_TITLE) {
        throw new Error('No se pudo verificar la creación del registro privado.');
      }
      props.setProperty(CISAM_COMMITTEE_JOURNAL_PROPERTY, journalId);
      props.setProperty(CISAM_COMMITTEE_JOURNAL_TITLE_PROPERTY, PHASE1_COMMITTEE_JOURNAL_TITLE);
      props.setProperty(CISAM_COMMITTEE_JOURNAL_OWNER_PROPERTY, PHASE1_COMMITTEE_OWNER);
    }
    cisamCommitteeVerifyJournal_();
    const journalRange = CISAM_COMMITTEE_JOURNAL_SHEET + '!A1:H1';
    if (!cisamCommitteeValues_(journalId, journalRange).length) {
      phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(journalId) +
        '/values/' + encodeURIComponent(journalRange) + '?valueInputOption=RAW',
        { range: journalRange, majorDimension: 'ROWS', values: [CISAM_COMMITTEE_JOURNAL_HEADERS] });
    }
    cisamCommitteeJournalRows_();
    console.log('Copia ficticia y registro privado preparados.');
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

/** Solo concede lectura de la copia ficticia a la cuenta personal del ensayo. */
function phase1GrantCommitteeReader() {
  const actor = 'j.sarabia.marin@gmail.com';
  const id = cisamCommitteeVerifySource_();
  const path = '/files/' + encodeURIComponent(id) + '/permissions';
  const current = phase0DriveRequest_('get', path +
    '?fields=nextPageToken,permissions(id,type,role,emailAddress)&pageSize=100');
  if (current.nextPageToken || !Array.isArray(current.permissions) ||
      current.permissions.some(function (permission) { return permission.type !== 'user'; })) {
    throw new Error('La copia tiene permisos no previstos.');
  }
  if (!current.permissions.some(function (permission) {
    return cisamText_(permission.emailAddress).toLowerCase() === actor &&
      permission.role === 'reader';
  })) phase0DriveRequest_('post', path + '?sendNotificationEmail=false&fields=id',
    { type: 'user', role: 'reader', emailAddress: actor });
  if (!cisamCommitteeHasSourceAccess_(actor)) {
    throw new Error('No se pudo verificar la lectura de la copia ficticia.');
  }
  console.log('Lectura de la copia ficticia verificada para la cuenta personal de ensayo.');
}
