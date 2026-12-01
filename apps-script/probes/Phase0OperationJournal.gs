/** Registro duradero de operaciones, dentro de la hoja ficticia creada por la aplicación. */
const PHASE0_JOURNAL_TAB = 'OPERACIONES';
const PHASE0_JOURNAL_HEADERS = ['operationId', 'actor', 'caseId', 'decision', 'expectedVersion', 'createdAt'];
const PHASE0_LEGACY_OPERATION_ID = 'a30306b5-bb37-4cbc-85e5-71f850be0804';

/** Ejecutar una vez como propietario antes de publicar la resolución V3. */
function phase0PrepareOperationJournal() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const id = phase0CheckedCasesId_();
    const metadata = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
      '?fields=sheets(properties(title))');
    if (!(metadata.sheets || []).some(function (sheet) {
      return sheet.properties.title === PHASE0_JOURNAL_TAB;
    })) {
      phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(id) + ':batchUpdate', {
        requests: [{ addSheet: { properties: { title: PHASE0_JOURNAL_TAB,
          gridProperties: { rowCount: 1000, columnCount: 6, frozenRowCount: 1 } } } }]
      });
    }
    const header = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
      '/values/' + encodeURIComponent(PHASE0_JOURNAL_TAB + '!A1:F1'));
    if (!header.values || !header.values.length) {
      phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(id) +
        '/values/' + encodeURIComponent(PHASE0_JOURNAL_TAB + '!A1:F1') + '?valueInputOption=RAW', {
          range: PHASE0_JOURNAL_TAB + '!A1:F1', majorDimension: 'ROWS', values: [PHASE0_JOURNAL_HEADERS]
        });
    }
    phase0JournalRows_();
    const raw = PropertiesService.getScriptProperties()
      .getProperty('PHASE0_CASE_OP_' + PHASE0_LEGACY_OPERATION_ID);
    if (raw && !phase0JournalFind_(PHASE0_LEGACY_OPERATION_ID)) {
      const prior = JSON.parse(raw);
      if (prior.caseId !== 'F0-002' || prior.decision !== 'APROBADA' ||
          prior.actor !== PHASE0_CASES_READER || typeof prior.at !== 'string') {
        throw new Error('La operación anterior no coincide con la prueba.');
      }
      const intent = { operationId: PHASE0_LEGACY_OPERATION_ID, actor: prior.actor,
        caseId: prior.caseId, decision: prior.decision, expectedVersion: 1, at: prior.at };
      phase0JournalAppend_(intent);
      if (phase0JournalStatusUnlocked_({ actor: intent.actor }, intent).state !== 'applied') {
        throw new Error('La operación anterior no se pudo conciliar.');
      }
    }
    console.log('Registro de operaciones preparado y comprobado.');
  } finally { lock.releaseLock(); }
}

function phase0JournalRows_() {
  const id = phase0CheckedCasesId_();
  const result = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '/values/' + encodeURIComponent(PHASE0_JOURNAL_TAB + '!A:F') +
    '?valueRenderOption=UNFORMATTED_VALUE');
  const values = result.values || [];
  if (!values[0] || PHASE0_JOURNAL_HEADERS.some(function (header, i) {
    return values[0][i] !== header;
  })) throw new Error('El registro de operaciones ficticias no está preparado.');
  return values.slice(1);
}

function phase0JournalFind_(operationId) {
  if (typeof operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(operationId)) {
    throw new Error('Identificador de operación no válido.');
  }
  const matches = phase0JournalRows_().filter(function (row) { return row[0] === operationId; });
  if (matches.length > 1) throw new Error('Identificador duplicado en el registro.');
  if (!matches.length) return null;
  const row = matches[0];
  return { operationId: row[0], actor: row[1], caseId: row[2], decision: row[3],
    expectedVersion: Number(row[4]), at: row[5] };
}

function phase0JournalAppend_(intent) {
  if (phase0JournalFind_(intent.operationId)) throw new Error('La operación ya existe.');
  const id = phase0CheckedCasesId_();
  try {
    phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(id) +
      '/values/' + encodeURIComponent(PHASE0_JOURNAL_TAB + '!A:F') +
      ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', {
        majorDimension: 'ROWS', values: [[intent.operationId, intent.actor, intent.caseId,
          intent.decision, intent.expectedVersion, intent.at]]
      });
  } catch (error) {
    // La respuesta puede perderse después de que Sheets haya insertado la fila.
    const found = phase0JournalFind_(intent.operationId);
    if (!found) throw error;
  }
  const saved = phase0JournalFind_(intent.operationId);
  if (!saved || saved.actor !== intent.actor || saved.caseId !== intent.caseId ||
      saved.decision !== intent.decision || saved.expectedVersion !== intent.expectedVersion ||
      saved.at !== intent.at) throw new Error('No se pudo verificar el registro de la operación.');
  return saved;
}

function phase0ResolveCaseV3_(payload) {
  if (payload.caseId !== 'F0-002' || payload.decision !== 'APROBADA' ||
      payload.expectedVersion !== 1) throw new Error('Resolución fuera de la prueba autorizada.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const existing = phase0JournalFind_(payload.operationId);
    if (existing) {
      if (existing.actor !== payload.actor || existing.caseId !== payload.caseId ||
          existing.decision !== payload.decision || existing.expectedVersion !== payload.expectedVersion) {
        throw new Error('El identificador de operación pertenece a otra petición.');
      }
      return phase0JournalStatusUnlocked_(payload, existing);
    }
    const roles = phase0ReadRoles_();
    if (!roles[payload.actor] || !roles[payload.actor].resolve || !phase0HasCaseAccess_(payload.actor)) {
      throw new Error('Sin permiso de resolución de expedientes ficticios.');
    }
    const row = phase0CaseRows_()[1];
    if (row[4] !== 'PENDIENTE' || Number(row[5]) !== 1) {
      throw new Error('El expediente cambió o ya fue resuelto.');
    }
    const intent = phase0JournalAppend_({ operationId: payload.operationId, actor: payload.actor,
      caseId: payload.caseId, decision: payload.decision, expectedVersion: 1,
      at: new Date().toISOString() });
    const id = phase0CheckedCasesId_();
    phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(id) +
      '/values/' + encodeURIComponent(PHASE0_CASES_TAB + '!E3:I3') + '?valueInputOption=RAW', {
        range: PHASE0_CASES_TAB + '!E3:I3', majorDimension: 'ROWS',
        values: [['RESUELTO', 2, intent.decision, intent.actor, intent.at]]
      });
    return phase0JournalStatusUnlocked_(payload, intent);
  } finally { lock.releaseLock(); }
}

function phase0CaseOperationStatusV3_(payload) {
  if (!phase0HasCaseAccess_(payload.actor)) throw new Error('Sin permiso de consulta de expedientes ficticios.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const intent = phase0JournalFind_(payload.operationId);
    if (!intent) return { ok: true, operationId: payload.operationId, state: 'unknown' };
    if (intent.actor !== payload.actor) throw new Error('Operación de otra cuenta.');
    return phase0JournalStatusUnlocked_(payload, intent);
  } finally { lock.releaseLock(); }
}

function phase0JournalStatusUnlocked_(payload, intent) {
  if (!phase0HasCaseAccess_(payload.actor)) throw new Error('Sin permiso de consulta de expedientes ficticios.');
  const row = phase0CaseRows_()[1];
  const applied = row[4] === 'RESUELTO' && Number(row[5]) === 2 &&
    row[6] === intent.decision && row[7] === intent.actor && row[8] === intent.at;
  const pending = row[4] === 'PENDIENTE' && Number(row[5]) === intent.expectedVersion;
  return { ok: true, operationId: intent.operationId,
    state: applied ? 'applied' : pending ? 'not_applied' : 'needs_reconciliation',
    caseId: intent.caseId, decision: intent.decision, actor: intent.actor,
    status: row[4], version: Number(row[5]) };
}
