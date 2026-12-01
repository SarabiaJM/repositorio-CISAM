/** Expedientes inventados en una hoja creada por esta aplicación; nunca usa la hoja CISAM. */
const PHASE0_CASES_PROPERTY = 'PHASE0_CASES_FILE_ID';
const PHASE0_CASES_TITLE = 'CISAM fase 0 - expedientes ficticios';
const PHASE0_CASES_TAB = 'EXPEDIENTES';
const PHASE0_CASES_READER = 'j.sarabia.marin@gmail.com';
const PHASE0_CASES_OWNER = 'jsarabia@umh.es';
const PHASE0_CASES_HEADERS = ['ID', 'Tipo', 'Universidad ficticia', 'Resumen ficticio', 'Estado', 'Versión', 'Decisión', 'Actor', 'Fecha'];

/** Ejecutar una vez desde el editor con la cuenta propietaria. */
function phase0CreateCasesSheet() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty(PHASE0_CASES_PROPERTY)) throw new Error('La hoja ficticia ya está configurada.');
  const created = phase0SheetsRequest_('post', '/spreadsheets', {
    properties: { title: PHASE0_CASES_TITLE },
    sheets: [{ properties: {
      title: PHASE0_CASES_TAB,
      gridProperties: { rowCount: 20, columnCount: 9, frozenRowCount: 1 }
    } }]
  });
  const id = created.spreadsheetId;
  const sheet = (created.sheets || [])[0];
  if (!id || created.properties.title !== PHASE0_CASES_TITLE ||
      !sheet || sheet.properties.title !== PHASE0_CASES_TAB) {
    throw new Error('No se pudo verificar la hoja ficticia creada.');
  }
  props.setProperty(PHASE0_CASES_PROPERTY, id);
  const rows = [
    PHASE0_CASES_HEADERS,
    ['F0-001', 'Iniciativa nueva', 'Universidad Ejemplo A', 'Programa ficticio de mentoría', 'PENDIENTE', 1, '', '', ''],
    ['F0-002', 'Solicitud de cambio', 'Universidad Ejemplo B', 'Cambiar un texto ficticio', 'PENDIENTE', 1, '', '', '']
  ];
  phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(id) +
    '/values/' + encodeURIComponent(PHASE0_CASES_TAB + '!A1:I3') + '?valueInputOption=RAW', {
      range: PHASE0_CASES_TAB + '!A1:I3', majorDimension: 'ROWS', values: rows
    });
  phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(id) + ':batchUpdate', {
    requests: [
      { repeatCell: {
        range: { sheetId: sheet.properties.sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 9 },
        cell: { userEnteredFormat: {
          backgroundColor: { red: 0.93, green: 0.93, blue: 0.93 },
          textFormat: { bold: true }
        } }, fields: 'userEnteredFormat(backgroundColor,textFormat)'
      } },
      { updateDimensionProperties: {
        range: { sheetId: sheet.properties.sheetId, dimension: 'COLUMNS', startIndex: 3, endIndex: 4 },
        properties: { pixelSize: 280 }, fields: 'pixelSize'
      } }
    ]
  });
  if (phase0CaseRows_().length !== 2) throw new Error('No se pudo verificar el contenido ficticio.');
  console.log('Hoja ficticia creada: ' + id);
}

/** Ejecutar después de crear la hoja; solo concede lectura a la cuenta personal ya autorizada para la prueba. */
function phase0GrantCasesReader() {
  const id = phase0CheckedCasesId_();
  const permissions = phase0CasePermissions_();
  if (permissions.some(function (p) {
    return String(p.emailAddress || '').toLowerCase() === PHASE0_CASES_READER && p.role !== 'reader';
  })) throw new Error('La cuenta personal tiene un permiso distinto de lector.');
  if (!permissions.some(function (p) {
    return String(p.emailAddress || '').toLowerCase() === PHASE0_CASES_READER && p.role === 'reader';
  })) {
    phase0DriveRequest_('post', '/files/' + encodeURIComponent(id) +
      '/permissions?sendNotificationEmail=false&fields=id', {
        type: 'user', role: 'reader', emailAddress: PHASE0_CASES_READER
      });
  }
  if (!phase0HasCaseAccess_(PHASE0_CASES_READER)) throw new Error('No se verificó la lectura de la cuenta personal.');
  console.log('Lectura de la cuenta personal verificada en la hoja ficticia.');
}

function phase0CheckedCasesId_() {
  const id = PropertiesService.getScriptProperties().getProperty(PHASE0_CASES_PROPERTY);
  if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new Error('Falta la hoja de expedientes ficticios.');
  const file = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) + '?fields=id,name,mimeType,trashed');
  if (file.id !== id || file.name !== PHASE0_CASES_TITLE ||
      file.mimeType !== 'application/vnd.google-apps.spreadsheet' || file.trashed) {
    throw new Error('El archivo configurado no es la hoja ficticia esperada.');
  }
  const spreadsheet = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '?fields=spreadsheetId,properties(title),sheets(properties(title,sheetId))');
  if (spreadsheet.spreadsheetId !== id || spreadsheet.properties.title !== PHASE0_CASES_TITLE ||
      !(spreadsheet.sheets || []).some(function (s) { return s.properties.title === PHASE0_CASES_TAB; })) {
    throw new Error('La estructura de la hoja ficticia no coincide.');
  }
  return id;
}

function phase0CasePermissions_() {
  const id = phase0CheckedCasesId_();
  const result = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '/permissions?fields=nextPageToken,permissions(id,type,role,emailAddress)&pageSize=100');
  if (result.nextPageToken || (result.permissions || []).some(function (p) { return p.type !== 'user'; })) {
    throw new Error('La hoja ficticia tiene permisos no previstos.');
  }
  return result.permissions || [];
}

function phase0HasCaseAccess_(actor) {
  if (PHASE0_ROLE_TARGETS.indexOf(actor) === -1) return false;
  return phase0CasePermissions_().some(function (p) {
    return String(p.emailAddress || '').toLowerCase() === actor &&
      (p.role === 'owner' || p.role === 'reader' || p.role === 'writer');
  });
}

function phase0CaseRows_() {
  const id = phase0CheckedCasesId_();
  const result = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '/values/' + encodeURIComponent(PHASE0_CASES_TAB + '!A1:I3') + '?valueRenderOption=UNFORMATTED_VALUE');
  const values = result.values || [];
  if (!values[0] || PHASE0_CASES_HEADERS.some(function (header, i) { return values[0][i] !== header; }) ||
      !values[1] || values[1][0] !== 'F0-001' || !values[2] || values[2][0] !== 'F0-002') {
    throw new Error('Los expedientes ficticios no coinciden con la prueba.');
  }
  return values.slice(1);
}

function phase0ListCases_(actor) {
  if (!phase0HasCaseAccess_(actor)) throw new Error('Sin permiso de consulta de expedientes ficticios.');
  const rows = phase0CaseRows_();
  return { ok: true, actor: actor, cases: rows.map(function (row) {
    return { id: row[0], type: row[1], university: row[2], summary: row[3],
      status: row[4], version: Number(row[5]) };
  }) };
}

function phase0ResolveCaseV2_(payload) {
  if (payload.caseId !== 'F0-002' || payload.decision !== 'APROBADA' ||
      payload.expectedVersion !== 1) throw new Error('Resolución fuera de la prueba autorizada.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const auditKey = phase0CaseOperationKey_(payload.operationId);
    const existing = props.getProperty(auditKey);
    if (existing) {
      const prior = JSON.parse(existing);
      if (prior.actor !== payload.actor || prior.caseId !== payload.caseId || prior.decision !== payload.decision) {
        throw new Error('El identificador de operación pertenece a otra petición.');
      }
      return phase0CaseOperationStatusUnlocked_(payload, prior);
    }
    const roles = phase0ReadRoles_();
    if (!roles[payload.actor] || !roles[payload.actor].resolve || !phase0HasCaseAccess_(payload.actor)) {
      throw new Error('Sin permiso de resolución de expedientes ficticios.');
    }
    const index = payload.caseId === 'F0-001' ? 0 : 1;
    const row = phase0CaseRows_()[index];
    if (row[4] !== 'PENDIENTE' || Number(row[5]) !== payload.expectedVersion) {
      throw new Error('El expediente cambió o ya fue resuelto.');
    }
    const id = phase0CheckedCasesId_();
    const sheetRow = index + 2;
    const audit = { at: new Date().toISOString(), actor: payload.actor, caseId: payload.caseId,
      action: 'caseResolve', before: row[4], decision: payload.decision, state: 'pending' };
    props.setProperty(auditKey, JSON.stringify(audit));
    try {
      phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(id) +
        '/values/' + encodeURIComponent(PHASE0_CASES_TAB + '!E' + sheetRow + ':I' + sheetRow) + '?valueInputOption=RAW', {
          range: PHASE0_CASES_TAB + '!E' + sheetRow + ':I' + sheetRow, majorDimension: 'ROWS',
          values: [['RESUELTO', 2, payload.decision, payload.actor, audit.at]]
        });
      return phase0CaseOperationStatusUnlocked_(payload, audit);
    } catch (error) {
      if (audit.state === 'pending') {
        audit.state = 'needs_reconciliation';
        audit.error = String(error.message || error).slice(0, 200);
        props.setProperty(auditKey, JSON.stringify(audit));
      }
      throw error;
    }
  } finally { lock.releaseLock(); }
}

function phase0CaseOperationKey_(operationId) {
  if (typeof operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(operationId)) {
    throw new Error('Identificador de operación no válido.');
  }
  return 'PHASE0_CASE_OP_' + operationId;
}

function phase0CaseOperationStatus_(payload) {
  if (!phase0HasCaseAccess_(payload.actor)) throw new Error('Sin permiso de consulta de expedientes ficticios.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(phase0CaseOperationKey_(payload.operationId));
    if (!raw) return { ok: true, operationId: payload.operationId, state: 'unknown' };
    const audit = JSON.parse(raw);
    if (audit.actor !== payload.actor) throw new Error('Operación de otra cuenta.');
    return phase0CaseOperationStatusUnlocked_(payload, audit);
  } finally { lock.releaseLock(); }
}

function phase0CaseOperationStatusUnlocked_(payload, audit) {
  if (!phase0HasCaseAccess_(payload.actor)) throw new Error('Sin permiso de consulta de expedientes ficticios.');
  const row = phase0CaseRows_()[audit.caseId === 'F0-001' ? 0 : 1];
  const applied = row[4] === 'RESUELTO' && Number(row[5]) === 2 &&
    row[6] === audit.decision && row[7] === audit.actor && row[8] === audit.at;
  const pending = row[4] === 'PENDIENTE' && Number(row[5]) === 1;
  const state = applied ? 'applied' : pending ? 'not_applied' : 'needs_reconciliation';
  audit.state = state;
  audit.checkedAt = new Date().toISOString();
  PropertiesService.getScriptProperties().setProperty(phase0CaseOperationKey_(payload.operationId), JSON.stringify(audit));
  return { ok: true, operationId: payload.operationId, state: state,
    caseId: audit.caseId, decision: audit.decision, actor: audit.actor,
    status: row[4], version: Number(row[5]) };
}

function phase0SheetsRequest_(method, path, body) {
  const options = { method: method,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    contentType: 'application/json', muteHttpExceptions: true };
  if (body !== undefined) options.payload = JSON.stringify(body);
  const response = UrlFetchApp.fetch('https://sheets.googleapis.com/v4' + path, options);
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) {
    let message = '';
    try {
      const error = JSON.parse(response.getContentText()).error;
      message = String(error.message || error.status || '').slice(0, 180);
    } catch (_) {}
    throw new Error('Sheets HTTP ' + status + (message ? ' (' + message + ')' : ''));
  }
  const content = response.getContentText();
  return content ? JSON.parse(content) : {};
}
