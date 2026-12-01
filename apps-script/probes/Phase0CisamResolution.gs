/** Resoluciones aisladas de expedientes inventados con intención duradera. */
const PHASE0_CISAM_OPERATIONS_TAB = 'OPERACIONES_CISAM';
const PHASE0_CISAM_OPERATIONS_HEADERS =
  ['operationId', 'actor', 'decision', 'caseId', 'before', 'createdAt', 'reason'];
const PHASE0_CISAM_DECISIONS = {
  APPROVE_INITIATIVE: 'CISAM-900001',
  ARCHIVE_INITIATIVE: 'CISAM-900002',
  APPROVE_REQUEST: 'SOL-900001'
};

/** Ejecutar una vez como propietaria antes de publicar el flujo de resolución. */
function phase0PrepareCisamOperations() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const id = phase0FixtureIdForAccess_();
    const metadata = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
      '?fields=sheets(properties(title))');
    if (!(metadata.sheets || []).some(function (sheet) {
      return sheet.properties.title === PHASE0_CISAM_OPERATIONS_TAB;
    })) phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(id) + ':batchUpdate', {
      requests: [{ addSheet: { properties: { title: PHASE0_CISAM_OPERATIONS_TAB,
        gridProperties: { rowCount: 1000, columnCount: 7, frozenRowCount: 1 } } } }]
    });
    const range = PHASE0_CISAM_OPERATIONS_TAB + '!A1:G1';
    const read = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
      '/values/' + encodeURIComponent(range));
    if (!read.values || !read.values.length) phase0SheetsRequest_('put',
      '/spreadsheets/' + encodeURIComponent(id) + '/values/' + encodeURIComponent(range) +
      '?valueInputOption=RAW', { range: range, majorDimension: 'ROWS',
        values: [PHASE0_CISAM_OPERATIONS_HEADERS] });
    phase0CisamOperationRows_();
    console.log('Registro de operaciones CISAM ficticias preparado.');
  } finally { lock.releaseLock(); }
}

function phase0CisamOperationRows_() {
  const id = phase0FixtureIdForAccess_();
  const result = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '/values/' + encodeURIComponent(PHASE0_CISAM_OPERATIONS_TAB + '!A1:G1000') +
    '?valueRenderOption=UNFORMATTED_VALUE');
  const rows = result.values || [];
  if (!rows[0] || PHASE0_CISAM_OPERATIONS_HEADERS.some(function (header, i) {
    return rows[0][i] !== header;
  })) throw new Error('El registro de operaciones CISAM ficticias no está preparado.');
  return rows.slice(1);
}

function phase0CisamFindOperation_(operationId) {
  if (typeof operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(operationId)) {
    throw new Error('Identificador de operación no válido.');
  }
  const matches = phase0CisamOperationRows_().filter(function (row) {
    return row[0] === operationId;
  });
  if (matches.length > 1) throw new Error('Identificador duplicado en el registro ficticio.');
  if (!matches.length) return null;
  const row = matches[0];
  return { operationId: row[0], actor: row[1], decision: row[2], caseId: row[3],
    before: row[4], at: row[5], reason: row[6] || '' };
}

function phase0CisamAppendOperation_(intent) {
  if (phase0CisamFindOperation_(intent.operationId)) throw new Error('La operación ya existe.');
  const id = phase0FixtureIdForAccess_();
  try {
    phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(id) +
      '/values/' + encodeURIComponent(PHASE0_CISAM_OPERATIONS_TAB + '!A:G') +
      ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', {
        majorDimension: 'ROWS', values: [[intent.operationId, intent.actor, intent.decision,
          intent.caseId, intent.before, intent.at, intent.reason]]
      });
  } catch (error) {
    if (!phase0CisamFindOperation_(intent.operationId)) throw error;
  }
  const saved = phase0CisamFindOperation_(intent.operationId);
  if (!saved || Object.keys(intent).some(function (key) { return saved[key] !== intent[key]; })) {
    throw new Error('No se pudo verificar la intención de resolución.');
  }
  return saved;
}

function phase0CisamFixtureRows_(id) {
  return {
    master: phase0FixtureReadRows_(id, 'INICIATIVAS', PHASE0_CISAM_FIXTURE_MASTER_HEADERS, 3),
    request: phase0FixtureReadRows_(id, 'SOLICITUDES_CAMBIO',
      PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 2),
    history: phase0FixtureReadRows_(id, 'HISTORIAL_CAMBIOS',
      PHASE0_CISAM_FIXTURE_HISTORY_HEADERS, 2)
  };
}

function phase0CisamDecision_(payload) {
  if (PHASE0_CISAM_DECISIONS[payload.decision] !== payload.caseId) {
    throw new Error('Resolución fuera de los expedientes ficticios.');
  }
  if (payload.decision === 'ARCHIVE_INITIATIVE' &&
      payload.reason !== 'Retirada ficticia solicitada por la universidad') {
    throw new Error('El archivo ficticio exige un motivo explícito.');
  }
  if (payload.decision !== 'ARCHIVE_INITIATIVE' && payload.reason) {
    throw new Error('Motivo fuera de la prueba.');
  }
}

function phase0CisamBefore_(decision, rows) {
  const master = rows.master;
  const request = rows.request[0];
  const status = PHASE0_CISAM_FIXTURE_MASTER_HEADERS.indexOf('Estado');
  const publish = PHASE0_CISAM_FIXTURE_MASTER_HEADERS.indexOf('Publicar');
  const description = PHASE0_CISAM_FIXTURE_MASTER_HEADERS.indexOf(
    'Descripción de la Actividad / Acción / Iniciativa (máx. 250 palabras)');
  if (master.length !== 2 || master[0][0] !== 'CISAM-900001' ||
      master[1][0] !== 'CISAM-900002' || rows.request.length !== 1 ||
      request[0] !== 'SOL-900001') {
    throw new Error('Los expedientes ficticios han cambiado inesperadamente.');
  }
  if (decision === 'APPROVE_INITIATIVE' &&
      master[0][status] === 'Pendiente' && master[0][publish] === 'No') {
    return 'Pendiente/No';
  }
  if (decision === 'ARCHIVE_INITIATIVE' &&
      master[1][status] === 'Aprobada' && master[1][publish] === 'Sí') {
    return 'Aprobada/Sí';
  }
  const requestStatus = PHASE0_CISAM_FIXTURE_REQUEST_HEADERS.indexOf('Estado de la solicitud');
  if (decision === 'APPROVE_REQUEST' && request[requestStatus] === 'Pendiente' &&
      master[1][status] === 'Aprobada' && master[1][publish] === 'Sí' &&
      master[1][description] === 'Descripción anterior inventada.' &&
      !rows.history.length) return 'Pendiente';
  throw new Error('El expediente ya cambió o no tiene el estado previo esperado.');
}

function phase0CisamSheetIds_(id) {
  const response = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '?fields=sheets(properties(title,sheetId))');
  const result = {};
  (response.sheets || []).forEach(function (sheet) {
    result[sheet.properties.title] = sheet.properties.sheetId;
  });
  ['INICIATIVAS', 'SOLICITUDES_CAMBIO', 'HISTORIAL_CAMBIOS'].forEach(function (name) {
    if (result[name] == null) throw new Error('Falta ' + name + ' en el libro ficticio.');
  });
  return result;
}

function phase0CisamCell_(sheetId, row, column, value) {
  return { updateCells: { range: { sheetId: sheetId,
    startRowIndex: row - 1, endRowIndex: row,
    startColumnIndex: column - 1, endColumnIndex: column },
    rows: [{ values: [{ userEnteredValue: { stringValue: String(value) } }] }],
    fields: 'userEnteredValue' } };
}

function phase0CisamWriteRequests_(id, intent, rows) {
  const ids = phase0CisamSheetIds_(id);
  const marker = '[op:' + intent.operationId + ']';
  const master = PHASE0_CISAM_FIXTURE_MASTER_HEADERS;
  const request = PHASE0_CISAM_FIXTURE_REQUEST_HEADERS;
  const cell = function (name, row, headers, header, value) {
    return phase0CisamCell_(ids[name], row, headers.indexOf(header) + 1, value);
  };
  if (intent.decision === 'APPROVE_REQUEST') {
    const field = 'Descripción de la Actividad / Acción / Iniciativa (máx. 250 palabras)';
    const oldValue = rows.master[1][master.indexOf(field)];
    const newValue = rows.request[0][request.indexOf('Propuesta — ' + field)];
    if (oldValue !== 'Descripción anterior inventada.' || newValue !== 'Descripción nueva inventada.') {
      throw new Error('La propuesta ficticia no coincide.');
    }
    return [
      cell('INICIATIVAS', 3, master, field, newValue),
      cell('INICIATIVAS', 3, master, 'Fecha_última_revisión', intent.at),
      ...PHASE0_CISAM_FIXTURE_HISTORY_HEADERS.map(function (_, i) {
        return phase0CisamCell_(ids.HISTORIAL_CAMBIOS, 2, i + 1,
          ['HIST-900001', intent.caseId, 'CISAM-900002', intent.at, intent.actor,
            field, oldValue, newValue][i]);
      }),
      cell('SOLICITUDES_CAMBIO', 2, request, 'Estado de la solicitud', 'Aprobada'),
      cell('SOLICITUDES_CAMBIO', 2, request, 'Validación', 'Correcta'),
      cell('SOLICITUDES_CAMBIO', 2, request, 'Fecha de revisión', intent.at),
      cell('SOLICITUDES_CAMBIO', 2, request, 'Revisor', intent.actor),
      cell('SOLICITUDES_CAMBIO', 2, request, 'Motivo o comentarios de resolución', marker)
    ];
  }
  const row = intent.decision === 'APPROVE_INITIATIVE' ? 2 : 3;
  const approved = intent.decision === 'APPROVE_INITIATIVE';
  return [
    cell('INICIATIVAS', row, master, 'Estado', approved ? 'Aprobada' : 'Archivada'),
    cell('INICIATIVAS', row, master, 'Publicar', approved ? 'Sí' : 'No'),
    cell('INICIATIVAS', row, master, 'Fecha_última_revisión', intent.at),
    cell('INICIATIVAS', row, master, 'Responsable_revisión', intent.actor),
    cell('INICIATIVAS', row, master, 'Observaciones_revisión',
      (approved ? 'Aprobación ficticia' : intent.reason) + ' ' + marker)
  ];
}

function phase0ResolveCisamFixture_(payload) {
  phase0CisamDecision_(payload);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const existing = phase0CisamFindOperation_(payload.operationId);
    if (existing) {
      if (existing.actor !== payload.actor || existing.decision !== payload.decision ||
          existing.caseId !== payload.caseId || existing.reason !== (payload.reason || '')) {
        throw new Error('El identificador pertenece a otra petición.');
      }
      return phase0CisamOperationStatusUnlocked_(payload, existing);
    }
    const roles = phase0ReadRoles_();
    if (!roles[payload.actor] || !roles[payload.actor].resolve ||
        !phase0HasFixtureAccess_(payload.actor)) {
      throw new Error('Sin permiso de resolución del libro ficticio.');
    }
    const id = phase0FixtureIdForAccess_();
    const rows = phase0CisamFixtureRows_(id);
    const before = phase0CisamBefore_(payload.decision, rows);
    const intent = phase0CisamAppendOperation_({ operationId: payload.operationId,
      actor: payload.actor, decision: payload.decision, caseId: payload.caseId,
      before: before, at: Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd HH:mm:ss'),
      reason: payload.reason || '' });
    const requests = phase0CisamWriteRequests_(id, intent, rows);
    phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(id) + ':batchUpdate',
      { requests: requests });
    return phase0CisamOperationStatusUnlocked_(payload, intent);
  } finally { lock.releaseLock(); }
}

function phase0CisamOperationStatus_(payload) {
  if (!phase0HasFixtureAccess_(payload.actor)) {
    throw new Error('Sin permiso de consulta del libro ficticio.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const intent = phase0CisamFindOperation_(payload.operationId);
    if (!intent) return { ok: true, operationId: payload.operationId, state: 'unknown' };
    if (intent.actor !== payload.actor) throw new Error('Operación de otra cuenta.');
    return phase0CisamOperationStatusUnlocked_(payload, intent);
  } finally { lock.releaseLock(); }
}

function phase0CisamOperationStatusUnlocked_(payload, intent) {
  if (!phase0HasFixtureAccess_(payload.actor)) {
    throw new Error('Sin permiso de consulta del libro ficticio.');
  }
  const rows = phase0CisamFixtureRows_(phase0FixtureIdForAccess_());
  const master = PHASE0_CISAM_FIXTURE_MASTER_HEADERS;
  const request = PHASE0_CISAM_FIXTURE_REQUEST_HEADERS;
  const marker = '[op:' + intent.operationId + ']';
  let applied = false;
  let pending = false;
  if (intent.decision === 'APPROVE_REQUEST') {
    const field = 'Descripción de la Actividad / Acción / Iniciativa (máx. 250 palabras)';
    const line = rows.request[0] || [];
    const history = rows.history[0] || [];
    applied = line[request.indexOf('Estado de la solicitud')] === 'Aprobada' &&
      line[request.indexOf('Revisor')] === intent.actor &&
      line[request.indexOf('Motivo o comentarios de resolución')] === marker &&
      rows.master[1][master.indexOf(field)] === 'Descripción nueva inventada.' &&
      history[1] === intent.caseId && history[5] === field &&
      history[6] === 'Descripción anterior inventada.' &&
      history[7] === 'Descripción nueva inventada.';
    pending = line[request.indexOf('Estado de la solicitud')] === 'Pendiente' &&
      rows.master[1][master.indexOf(field)] === 'Descripción anterior inventada.' &&
      !history.length;
  } else {
    const line = rows.master[intent.decision === 'APPROVE_INITIATIVE' ? 0 : 1] || [];
    const newStatus = intent.decision === 'APPROVE_INITIATIVE' ? 'Aprobada' : 'Archivada';
    const newPublish = intent.decision === 'APPROVE_INITIATIVE' ? 'Sí' : 'No';
    applied = line[master.indexOf('Estado')] === newStatus &&
      line[master.indexOf('Publicar')] === newPublish &&
      line[master.indexOf('Fecha_última_revisión')] === intent.at &&
      line[master.indexOf('Responsable_revisión')] === intent.actor &&
      String(line[master.indexOf('Observaciones_revisión')] || '').includes(marker);
    pending = line[master.indexOf('Estado')] + '/' +
      line[master.indexOf('Publicar')] === intent.before;
  }
  return { ok: true, operationId: intent.operationId,
    state: applied ? 'applied' : pending ? 'not_applied' : 'needs_reconciliation',
    actor: intent.actor, decision: intent.decision, caseId: intent.caseId };
}
