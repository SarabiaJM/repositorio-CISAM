/** Orquestación local del futuro backend. Las dependencias vienen del servidor firmado. */
function cisamCommitteeSheetMetadata_(bookId) {
  const response = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(bookId) +
    '?fields=sheets(properties(title,sheetId,gridProperties(rowCount)))');
  const result = {};
  (response.sheets || []).forEach(function (sheet) {
    const props = sheet.properties || {};
    if (result[props.title]) throw new Error('Pestaña duplicada: ' + props.title + '.');
    result[props.title] = { id: props.sheetId,
      rowCount: props.gridProperties && props.gridProperties.rowCount };
  });
  [CISAM_CFG.SHEETS.MASTER, CISAM_CFG.SHEETS.REQUESTS, CISAM_CFG.SHEETS.HISTORY]
    .forEach(function (name) {
      if (!result[name] || !Number.isInteger(result[name].id)) {
        throw new Error('Falta la pestaña ' + name + '.');
      }
    });
  return result;
}

function cisamCommitteeHistoryPosition_(bookId, count) {
  if (!Number.isInteger(count) || count < 0) throw new Error('Número de cambios no válido.');
  if (!count) return { startRow: 2, ids: [] };
  const rows = cisamCommitteeValues_(bookId, CISAM_CFG.SHEETS.HISTORY + '!A1:H');
  if (!rows[0] || CISAM_CFG.HISTORY_HEADERS.some(function (header, index) {
    return rows[0][index] !== header;
  })) throw new Error('Encabezados del historial no válidos.');
  let maximum = 0;
  const seen = {};
  rows.slice(1).forEach(function (row) {
    const id = normalizeCisamHeader_(row[0]);
    const match = /^HIST-(\d+)$/i.exec(id);
    if (!match || seen[id.toUpperCase()]) {
      throw new Error('El historial contiene una fila sin ID válido o un ID duplicado.');
    }
    seen[id.toUpperCase()] = true;
    maximum = Math.max(maximum, Number(match[1]));
  });
  return { startRow: rows.length + 1,
    ids: Array.from({ length: count }, function (_, index) {
      return 'HIST-' + String(maximum + index + 1).padStart(6, '0');
    }) };
}

function cisamCommitteeHistoryCount_(record, snapshot) {
  if (!/^CAMBIO-\d+$/.test(record.caseId) || record.decision !== CISAM_CFG.VALUES.APPROVED) return 0;
  const requestMap = cisamDecisionHeaderMap_(snapshot.headers, cisamRequestHeaders_());
  const masterMap = cisamDecisionHeaderMap_(snapshot.masterHeaders, CISAM_CFG.MASTER_HEADERS);
  return cisamRequestDecisionPlan_(snapshot.row, requestMap, snapshot.masterRow, masterMap,
    record.decision, record.actor, record.reason, record.createdAt,
    record.operationId).historyEntries.length;
}

function cisamCommitteeDependencies_() {
  return { readRoles: phase0ReadRoles_,
    hasEffectiveRead: cisamCommitteeHasSourceAccess_,
    verifySource: cisamCommitteeVerifySource_ };
}

function cisamCommitteeRequireInterfaceMode_(bookId) {
  bookId = bookId || cisamCommitteeSourceId_();
  let rows;
  try {
    rows = cisamCommitteeValues_(bookId, CISAM_WRITER_CONTROL_SHEET + '!A1:B2');
  } catch (_) {
    throw new Error('No se pudo comprobar el modo de escritura del comité.');
  }
  const mode = cisamWriterModeFromRows_(rows);
  if (mode !== 'INTERFAZ') {
    throw new Error('La resolución desde la interfaz está desactivada. Modo actual: ' + mode + '.');
  }
}

/** Bandeja de consulta: proyecta solo los campos necesarios para elegir una ficha. */
function cisamCommitteeList_(actor) {
  const dependencies = cisamCommitteeDependencies_();
  const bookId = dependencies.verifySource();
  if (!dependencies.hasEffectiveRead(actor)) throw new Error('Sin permiso de consulta de expedientes.');
  const cases = [];
  const universitiesById = {};
  [
    { sheet: CISAM_CFG.SHEETS.MASTER, required: CISAM_CFG.MASTER_HEADERS,
      id: 'ID', status: 'Estado', type: 'Iniciativa' },
    { sheet: CISAM_CFG.SHEETS.REQUESTS, required: cisamRequestHeaders_(),
      id: 'ID de solicitud', status: 'Estado de la solicitud', type: 'Solicitud de cambio' }
  ].forEach(function (source) {
    const headers = (cisamCommitteeValues_(bookId, source.sheet + '!1:1')[0] || []).map(cisamText_);
    const map = cisamDecisionHeaderMap_(headers, source.required);
    const lastColumn = cisamCommitteeColumnLetter_(headers.length);
    const rows = cisamCommitteeValues_(bookId, source.sheet + '!A2:' + lastColumn);
    const seen = {};
    rows.forEach(function (row) {
      const id = normalizeCisamHeader_(row[map.column(source.id) - 1]).toUpperCase();
      if (!id) return;
      if (!(source.type === 'Iniciativa' ? /^CISAM-\d+$/.test(id) : /^CAMBIO-\d+$/.test(id)) || seen[id]) {
        throw new Error('La bandeja contiene un ID inválido o duplicado en ' + source.sheet + '.');
      }
      seen[id] = true;
      const read = function (header) { return cisamText_(row[map.column(header) - 1]); };
      if (source.type === 'Iniciativa') {
        universitiesById[id] = read('Universidad');
        cases.push({ id: id, type: source.type, status: read(source.status),
          publish: read('Publicar'),
          title: read('Nombre de la Actividad / Acción / Iniciativa'),
          university: read('Universidad'), date: read('Fecha_última_revisión') || read('Fecha_alta') });
      } else {
        const initiativeId = normalizeCisamHeader_(read('ID CISAM afectado')).toUpperCase();
        const requestType = read('Tipo de solicitud') === CISAM_CFG.VALUES.REQUEST_ARCHIVE ?
          'Solicitud de archivo' : source.type;
        cases.push({ id: id, type: requestType, status: read(source.status),
          title: read('Identificación completa de la iniciativa seleccionada') || initiativeId,
          university: universitiesById[initiativeId] || '',
          date: read('Fecha de solicitud'), initiativeId: initiativeId });
      }
    });
  });
  return { ok: true, cases: cases };
}

/** Ficha para la interfaz: las huellas proceden de las filas leídas por el servidor. */
function cisamCommitteeCase_(caseId, actor) {
  const dependencies = cisamCommitteeDependencies_();
  dependencies.verifySource();
  if (!dependencies.hasEffectiveRead(actor)) throw new Error('Sin permiso de consulta del expediente.');
  const snapshot = cisamCommitteeReadSnapshotRest_({ caseId: normalizeCisamHeader_(caseId).toUpperCase() });
  return { ok: true, caseId: caseId, headers: snapshot.headers, row: snapshot.row,
    expectedHash: cisamCommitteeHash_(snapshot.row),
    masterHeaders: snapshot.masterHeaders || null, masterRow: snapshot.masterRow || null,
    expectedMasterHash: snapshot.masterRow ? cisamCommitteeHash_(snapshot.masterRow) : '' };
}

function cisamCommitteeBackendResolve_(payload) {
  return cisamCommitteeResolveRest_(payload, payload.actor, cisamCommitteeDependencies_());
}

function cisamCommitteeBackendStatus_(payload) {
  const dependencies = cisamCommitteeDependencies_();
  dependencies.verifySource();
  cisamCommitteeVerifyJournal_();
  return cisamCommitteeOperationStatus_(payload.operationId, payload.actor,
    dependencies.hasEffectiveRead, cisamCommitteeReadSnapshotRest_);
}

/** Nunca repite el lote para un operationId reservado, incluso si la respuesta HTTP se pierde. */
function cisamCommitteeResolveRest_(payload, actor, dependencies) {
  if (!dependencies || typeof dependencies.readRoles !== 'function' ||
      typeof dependencies.hasEffectiveRead !== 'function' ||
      typeof dependencies.verifySource !== 'function') {
    throw new Error('Faltan las comprobaciones de confianza del servidor.');
  }
  const operationId = cisamReviewOperationId_({ operationId: payload.operationId,
    beforeCommit: function () {} });
  const caseId = normalizeCisamHeader_(payload.caseId).toUpperCase();
  const decision = payload.decision;
  const reason = cisamText_(payload.reason).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(actor || '') ||
      !(/^CISAM-\d+$/.test(caseId) &&
        [CISAM_CFG.VALUES.APPROVED, CISAM_CFG.VALUES.ARCHIVED].indexOf(decision) !== -1 ||
        /^CAMBIO-\d+$/.test(caseId) &&
        [CISAM_CFG.VALUES.APPROVED, CISAM_CFG.VALUES.REJECTED].indexOf(decision) !== -1) ||
      reason.length > 2000 ||
      !/^[0-9a-f]{64}$/i.test(payload.expectedHash || '') ||
      (decision === CISAM_CFG.VALUES.APPROVED && /^CAMBIO-\d+$/.test(caseId) &&
        !/^[0-9a-f]{64}$/i.test(payload.expectedMasterHash || ''))) {
    throw new Error('Datos de resolución no válidos.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const bookId = cisamCommitteeSourceId_();
    if (dependencies.verifySource() !== bookId) throw new Error('El libro configurado no es el previsto.');
    cisamCommitteeVerifyJournal_();
    const existing = cisamCommitteeJournalFind_(operationId);
    if (existing) {
      if (existing.actor !== actor || existing.caseId !== caseId ||
          existing.decision !== decision || existing.reason !== reason ||
          existing.beforeHash !== payload.expectedHash.toLowerCase() ||
          existing.masterBeforeHash !== (payload.expectedMasterHash || '').toLowerCase()) {
        throw new Error('El identificador pertenece a otra petición.');
      }
      if (!dependencies.hasEffectiveRead(actor)) throw new Error('Sin permiso de consulta del expediente.');
      return cisamCommitteeOperationStatusUnlocked_(existing, cisamCommitteeReadSnapshotRest_);
    }
    cisamCommitteeRequireInterfaceMode_(bookId);
    const roles = dependencies.readRoles();
    if (!roles[actor] || !roles[actor].resolve || !dependencies.hasEffectiveRead(actor)) {
      throw new Error('Sin permiso vigente para resolver este expediente.');
    }
    const snapshot = cisamCommitteeReadSnapshotRest_({ caseId: caseId });
    const beforeHash = cisamCommitteeHash_(snapshot.row);
    const masterBeforeHash = decision === CISAM_CFG.VALUES.APPROVED && /^CAMBIO-\d+$/.test(caseId) ?
      cisamCommitteeHash_(snapshot.masterRow) : '';
    if (beforeHash !== payload.expectedHash.toLowerCase() ||
        masterBeforeHash !== (payload.expectedMasterHash || '').toLowerCase()) {
      throw new Error('El expediente ha cambiado desde la consulta. Vuelva a abrir su ficha.');
    }
    const record = { operationId: operationId, actor: actor, caseId: caseId,
      decision: decision, reason: reason, createdAt: cisamDateText_(new Date()),
      beforeHash: beforeHash, masterBeforeHash: masterBeforeHash };
    const metadata = cisamCommitteeSheetMetadata_(bookId);
    const historyCount = cisamCommitteeHistoryCount_(record, snapshot);
    const historyPosition = cisamCommitteeHistoryPosition_(bookId, historyCount);
    const sheetIds = {};
    Object.keys(metadata).forEach(function (name) { sheetIds[name] = metadata[name].id; });
    const plan = cisamCommitteeWritePlan_(record, snapshot, sheetIds, historyPosition);
    const batch = plan.requests.slice();
    if (historyCount) {
      const requiredLastRow = historyPosition.startRow + historyCount - 1;
      const extra = requiredLastRow - metadata[CISAM_CFG.SHEETS.HISTORY].rowCount;
      if (extra > 0) batch.unshift({ appendDimension: {
        sheetId: sheetIds[CISAM_CFG.SHEETS.HISTORY], dimension: 'ROWS', length: extra
      } });
    }
    cisamCommitteeBeforeCommit_(actor, dependencies.readRoles,
      dependencies.hasEffectiveRead)({ operationId: operationId, caseId: caseId,
      decision: decision, reviewer: actor, reason: reason, reviewedAt: record.createdAt,
      before: snapshot.row, masterBefore: masterBeforeHash ? snapshot.masterRow : null });
    let transportError = false;
    try {
      phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(bookId) + ':batchUpdate',
        { requests: batch });
    } catch (_) {
      transportError = true;
    }
    const result = cisamCommitteeOperationStatusUnlocked_(record, cisamCommitteeReadSnapshotRest_);
    return { ok: true, operationId: operationId, actor: actor, caseId: caseId,
      decision: decision, state: result.state, recovered: transportError,
      selectorSync: result.state === 'applied' && plan.selectorRelevant ? 'pending' : 'not_required' };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
