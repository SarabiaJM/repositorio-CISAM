/** Registro privado para el futuro servidor de decisiones; no se instala en el menú actual. */
const CISAM_COMMITTEE_JOURNAL_PROPERTY = 'CISAM_COMMITTEE_JOURNAL_ID';
const CISAM_COMMITTEE_JOURNAL_TITLE_PROPERTY = 'CISAM_COMMITTEE_JOURNAL_TITLE';
const CISAM_COMMITTEE_JOURNAL_OWNER_PROPERTY = 'CISAM_COMMITTEE_JOURNAL_OWNER';
const CISAM_COMMITTEE_JOURNAL_SHEET = 'OPERACIONES_COMITE';
const CISAM_COMMITTEE_JOURNAL_HEADERS = [
  'operationId', 'actor', 'caseId', 'decision', 'reason', 'createdAt',
  'beforeHash', 'masterBeforeHash'
];

function cisamCommitteeJournalId_() {
  const id = PropertiesService.getScriptProperties().getProperty(CISAM_COMMITTEE_JOURNAL_PROPERTY);
  if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) {
    throw new Error('No se ha configurado el registro privado de operaciones.');
  }
  return id;
}

function cisamCommitteeVerifyJournal_() {
  const props = PropertiesService.getScriptProperties();
  const id = cisamCommitteeJournalId_();
  const title = props.getProperty(CISAM_COMMITTEE_JOURNAL_TITLE_PROPERTY);
  const owner = cisamText_(props.getProperty(CISAM_COMMITTEE_JOURNAL_OWNER_PROPERTY)).toLowerCase();
  if (!title || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) {
    throw new Error('Faltan el nombre o la propietaria esperados del registro privado.');
  }
  const file = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '?fields=id,name,mimeType,trashed,owners(emailAddress)');
  if (file.id !== id || file.name !== title || file.trashed ||
      file.mimeType !== 'application/vnd.google-apps.spreadsheet' ||
      !Array.isArray(file.owners) || file.owners.length !== 1 ||
      cisamText_(file.owners[0].emailAddress).toLowerCase() !== owner) {
    throw new Error('El registro privado no coincide con el archivo previsto.');
  }
  const permissions = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '/permissions?fields=nextPageToken,permissions(type,role,emailAddress)&pageSize=100');
  if (permissions.nextPageToken || !Array.isArray(permissions.permissions) ||
      permissions.permissions.length !== 1 ||
      permissions.permissions[0].type !== 'user' ||
      permissions.permissions[0].role !== 'owner' ||
      cisamText_(permissions.permissions[0].emailAddress).toLowerCase() !== owner) {
    throw new Error('El registro de operaciones debe ser privado de la cuenta propietaria.');
  }
  return id;
}

/** Usa la API REST compatible con drive.file en el proyecto aislado. */
function cisamCommitteeJournalRows_() {
  const id = cisamCommitteeJournalId_();
  const range = CISAM_COMMITTEE_JOURNAL_SHEET + '!A1:H';
  const response = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '/values/' + encodeURIComponent(range) + '?valueRenderOption=FORMATTED_VALUE');
  const rows = response.values || [];
  if (!rows[0] || CISAM_COMMITTEE_JOURNAL_HEADERS.some(function (header, index) {
    return rows[0][index] !== header;
  })) throw new Error('El registro privado de operaciones no tiene los encabezados previstos.');
  return rows.slice(1);
}

function cisamCommitteeHash_(values) {
  if (values == null) return '';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(values.map(cisamText_)), Utilities.Charset.UTF_8);
  return bytes.map(function (value) {
    return ('0' + (value & 255).toString(16)).slice(-2);
  }).join('');
}

function cisamCommitteeJournalFind_(operationId) {
  const id = cisamReviewOperationId_({ operationId: operationId, beforeCommit: function () {} });
  const matches = cisamCommitteeJournalRows_().filter(function (row) { return row[0] === id; });
  if (matches.length > 1) throw new Error('Identificador de operación duplicado.');
  if (!matches.length) return null;
  const row = matches[0];
  return { operationId: row[0], actor: row[1], caseId: row[2], decision: row[3],
    reason: row[4], createdAt: row[5], beforeHash: row[6], masterBeforeHash: row[7] };
}

/** Se invoca solo desde el callback beforeCommit, que se ejecuta con el bloqueo adquirido. */
function cisamCommitteeJournalAppend_(record) {
  if (cisamCommitteeJournalFind_(record.operationId)) {
    throw new Error('El identificador de operación ya está reservado; consulte su resultado.');
  }
  const id = cisamCommitteeJournalId_();
  const values = [record.operationId, record.actor, record.caseId, record.decision,
    record.reason, record.createdAt, record.beforeHash, record.masterBeforeHash];
  try {
    phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(id) +
      '/values/' + encodeURIComponent(CISAM_COMMITTEE_JOURNAL_SHEET + '!A:H') +
      ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',
      { majorDimension: 'ROWS', values: [values] });
  } catch (error) {
    const savedAfterError = cisamCommitteeJournalFind_(record.operationId);
    if (!savedAfterError) throw error;
  }
  const saved = cisamCommitteeJournalFind_(record.operationId);
  if (!saved || CISAM_COMMITTEE_JOURNAL_HEADERS.some(function (header, index) {
    return cisamText_(saved[header]) !== cisamText_(values[index]);
  })) throw new Error('No se pudo verificar la reserva de la operación.');
  return saved;
}

/** Las funciones de identidad, roles y acceso deben proceder del servidor, nunca del navegador. */
function cisamCommitteeBeforeCommit_(actor, readRoles, hasEffectiveRead) {
  if (typeof readRoles !== 'function' || typeof hasEffectiveRead !== 'function') {
    throw new Error('Faltan los verificadores de acceso del servidor.');
  }
  return function (review) {
    const roles = readRoles();
    if (!actor || review.reviewer !== actor || !roles[actor] || !roles[actor].resolve ||
        !hasEffectiveRead(actor)) {
      throw new Error('Sin permiso vigente para resolver este expediente.');
    }
    cisamCommitteeJournalAppend_({ operationId: review.operationId, actor: actor,
      caseId: review.caseId, decision: review.decision,
      reason: cisamText_(review.reason).trim(), createdAt: review.reviewedAt,
      beforeHash: cisamCommitteeHash_(review.before),
      masterBeforeHash: cisamCommitteeHash_(review.masterBefore) });
  };
}

/** Lectura de resultado: nunca reenvía la escritura ni interpreta unknown como ausencia de aplicación. */
function cisamCommitteeOperationStatus_(operationId, actor, hasEffectiveRead, readSnapshot) {
  if (typeof hasEffectiveRead !== 'function' || typeof readSnapshot !== 'function' ||
      !actor || !hasEffectiveRead(actor)) {
    throw new Error('Sin permiso de consulta del expediente.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const record = cisamCommitteeJournalFind_(operationId);
    if (!record) return { operationId: operationId, state: 'unknown' };
    if (record.actor !== actor) throw new Error('La operación pertenece a otra cuenta.');
    return cisamCommitteeOperationStatusUnlocked_(record, readSnapshot);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

/** Requiere que el llamador ya tenga el bloqueo y haya comprobado la lectura. */
function cisamCommitteeOperationStatusUnlocked_(record, readSnapshot) {
    const marker = cisamReviewOperationMarker_(record.operationId);
    const snapshot = readSnapshot(record);
    if (!snapshot || !Array.isArray(snapshot.headers) || !Array.isArray(snapshot.row)) {
      throw new Error('No se pudo leer el expediente para conciliar la operación.');
    }
    const value = function (headers, row, header) {
      const index = headers.indexOf(header);
      if (index < 0) throw new Error('Falta un encabezado para conciliar: ' + header + '.');
      return cisamText_(row[index]);
    };
    const padded = function (row, headers) {
      return headers.map(function (_, index) { return cisamText_(row[index]); });
    };
    let applied = false;
    let untouched = false;
    if (/^CISAM-\d+$/.test(record.caseId)) {
      // La ficha conserva marcas anteriores al reabrir o archivar otra vez la iniciativa.
      // La marca se escribe en el mismo lote que la decisión; prueba su aplicación histórica.
      applied = value(snapshot.headers, snapshot.row, 'Observaciones_revisión').indexOf(marker) !== -1;
      untouched = cisamCommitteeHash_(padded(snapshot.row, snapshot.headers)) === record.beforeHash;
    } else if (/^CAMBIO-\d+$/.test(record.caseId)) {
      applied = value(snapshot.headers, snapshot.row, 'Estado de la solicitud') === record.decision &&
        value(snapshot.headers, snapshot.row, 'Motivo o comentarios de resolución').indexOf(marker) !== -1;
      untouched = cisamCommitteeHash_(padded(snapshot.row, snapshot.headers)) === record.beforeHash;
      if (untouched && record.masterBeforeHash) {
        if (!Array.isArray(snapshot.masterHeaders) || !Array.isArray(snapshot.masterRow)) {
          throw new Error('Falta la iniciativa vinculada para conciliar la solicitud.');
        }
        untouched = cisamCommitteeHash_(padded(snapshot.masterRow, snapshot.masterHeaders)) ===
          record.masterBeforeHash;
      }
    } else throw new Error('El registro contiene un expediente no válido.');
    return { operationId: record.operationId, actor: record.actor,
      caseId: record.caseId, decision: record.decision,
      state: applied ? 'applied' : untouched ? 'not_applied' : 'needs_reconciliation' };
}
