/** Aceptación RC1. Todas las escrituras exigen la copia ficticia por ID. */
const CISAM_RC_BOOK = '1pBvjUP_1Vd8ol44UBHf3DAfJlKn9x-3ruFoyXoTGKoc';

function cisamRcSource_() {
  const id = cisamCommitteeVerifySource_();
  if (id !== CISAM_RC_BOOK) throw new Error('RC1 solo admite la copia ficticia.');
  return id;
}

/** Migración aditiva. Conserva posiciones, valores e historial de columnas existentes. */
function prepararCandidataRc1() {
  const id = cisamRcSource_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    cisamCommitteeRequireInterfaceMode_(id);
    cisamCommitteeVerifyJournal_();
    const meta = cisamCommitteeSheetMetadata_(id);
    const dimensions = phase0SheetsRequest_('get', '/spreadsheets/' + id +
      '?fields=sheets(properties(title,gridProperties(columnCount)))').sheets;
    const entries = [[CISAM_CFG.SHEETS.MASTER, CISAM_CFG.MASTER_HEADERS],
      [CISAM_CFG.SHEETS.REQUESTS, cisamRequestHeaders_()]];
    const changes = [];
    entries.forEach(function (entry) {
      const current = cisamCommitteeValues_(id, entry[0] + '!1:1')[0] || [];
      if (!current.length || new Set(current).size !== current.length) {
        throw new Error('Esquema vacío o duplicado.');
      }
      const missing = entry[1].filter(function (header) { return current.indexOf(header) < 0; });
      if (!missing.length) return;
      const dimension = dimensions.find(function (sheet) { return sheet.properties.title === entry[0]; });
      const extra = current.length + missing.length - dimension.properties.gridProperties.columnCount;
      if (extra > 0) changes.push({ appendDimension: { sheetId: meta[entry[0]].id,
        dimension: 'COLUMNS', length: extra } });
      changes.push(cisamUpdateRowRequest_(meta[entry[0]].id, 1, current.length + 1, missing));
    });
    if (changes.length) phase0SheetsRequest_('post', '/spreadsheets/' + id + ':batchUpdate',
      { requests: changes });
    entries.forEach(function (entry) {
      cisamDecisionHeaderMap_(cisamCommitteeValues_(id, entry[0] + '!1:1')[0], entry[1]);
    });
    console.log(JSON.stringify({ rc: 'RC1', sourceId: id, migratedSheets: changes.length }));
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

/** Comprobación de aceptación independiente de los botones de resolución. */
function verificarCandidataRc1() {
  const id = cisamRcSource_();
  const mode = cisamWriterModeFromRows_(cisamCommitteeValues_(id, 'CONTROL_COMITE!A1:B2'));
  const cases = ['CAMBIO-910004', 'CAMBIO-910005', 'CAMBIO-910006'];
  const history = cisamCommitteeValues_(id, CISAM_CFG.SHEETS.HISTORY + '!A:H').slice(1);
  const results = cases.map(function (caseId) {
    const snapshot = cisamCommitteeReadSnapshotRest_({ caseId: caseId });
    const map = cisamDecisionHeaderMap_(snapshot.headers, cisamRequestHeaders_());
    const rows = history.filter(function (row) { return row[1] === caseId; });
    const approved = snapshot.row[map.column('Estado de la solicitud') - 1] === 'Aprobada';
    if (!approved || rows.length !== 1) throw new Error('Aceptación fallida en ' + caseId);
    return { caseId: caseId, historyId: rows[0][0], approved: approved };
  });
  if (mode !== 'INTERFAZ') throw new Error('La copia debe quedar en INTERFAZ.');
  console.log(JSON.stringify({ rc: 'RC1', mode: mode, preservedDecisions: results }));
}

/** Ensayo de lectura directa sin notificaciones ni cambios de rol. */
function verificarAccesoCandidataRc1() {
  const id = cisamRcSource_();
  const actor = 'nsempere@umh.es';
  const endpoint = '/files/' + id + '/permissions';
  if (cisamCommitteeHasSourceAccess_(actor)) {
    throw new Error('La cuenta ya tiene acceso. No se modificará su permiso existente.');
  }
  let created;
  try {
    created = phase0DriveRequest_('post', endpoint + '?sendNotificationEmail=false&fields=id',
      { type: 'user', role: 'reader', emailAddress: actor });
    if (!created.id || !cisamCommitteeHasSourceAccess_(actor)) throw new Error('Alta no confirmada.');
    console.log(JSON.stringify({ rc: 'RC1', actor: actor, effectiveRead: true }));
  } finally {
    if (created && created.id) phase0DriveRequest_('delete', endpoint + '/' + created.id);
  }
  if (cisamCommitteeHasSourceAccess_(actor)) throw new Error('Baja no confirmada.');
  console.log(JSON.stringify({ rc: 'RC1', actor: actor, effectiveRead: false,
    restored: true, personalInteractionRequired: false }));
}

function protegerControlCandidataRc1() {
  const id = cisamRcSource_();
  const metadata = phase0SheetsRequest_('get', '/spreadsheets/' + id +
    '?fields=sheets(properties(title,sheetId),protectedRanges(protectedRangeId,description))');
  const sheet = metadata.sheets.find(function (item) { return item.properties.title === 'CONTROL_COMITE'; });
  if (!sheet) throw new Error('Falta el control de la copia.');
  const description = 'CISAM RC1 - control de escritura de la copia ficticia';
  const existing = (sheet.protectedRanges || []).filter(function (range) {
    return range.description === description;
  });
  if (existing.length > 1) throw new Error('Protección RC1 duplicada.');
  if (!existing.length) phase0SheetsRequest_('post', '/spreadsheets/' + id + ':batchUpdate', {
    requests: [{ addProtectedRange: { protectedRange: {
      range: { sheetId: sheet.properties.sheetId },
      description: description, warningOnly: false,
      editors: { users: ['jsarabia@umh.es'], domainUsersCanEdit: false }
    } } }]
  });
  console.log('CONTROL_COMITE protegido para la propietaria en la copia ficticia.');
}

/** Reproduce una carpeta compartida sin mover el libro de expedientes. */
function verificarHerenciaCandidataRc1() {
  cisamRcSource_();
  const props = PropertiesService.getScriptProperties();
  let folder = props.getProperty('CISAM_RC1_ACCESS_FOLDER');
  if (!folder) {
    folder = phase0DriveRequest_('post', '/files?fields=id', {
      name: 'CISAM RC1 - carpeta ficticia de permisos',
      mimeType: 'application/vnd.google-apps.folder'
    }).id;
    if (!folder) throw new Error('No se confirmó la carpeta ficticia.');
    props.setProperty('CISAM_RC1_ACCESS_FOLDER', folder);
  }
  let file = props.getProperty('CISAM_RC1_ACCESS_CHILD');
  if (!file) {
    file = phase0DriveRequest_('post', '/files?fields=id', {
      name: 'CISAM RC1 - hoja vacía de acceso heredado',
      mimeType: 'application/vnd.google-apps.spreadsheet', parents: [folder]
    }).id;
    if (!file) throw new Error('No se confirmó la hoja ficticia.');
    props.setProperty('CISAM_RC1_ACCESS_CHILD', file);
  }
  const actor = 'nsempere@umh.es';
  if (cisamCommitteeHasFileAccess_(file, actor)) throw new Error('La cuenta ya tiene acceso.');
  let permission;
  try {
    permission = phase0DriveRequest_('post', '/files/' + folder +
      '/permissions?sendNotificationEmail=false&fields=id', {
      type: 'user', role: 'reader', emailAddress: actor
    });
    let inheritedRead = false;
    for (let attempt = 0; permission.id && attempt < 4; attempt++) {
      if (attempt) Utilities.sleep(3000);
      if (cisamCommitteeHasFileAccess_(file, actor)) { inheritedRead = true; break; }
    }
    if (!permission.id || !inheritedRead) {
      throw new Error('No se confirmó la lectura heredada.');
    }
    console.log(JSON.stringify({ rc: 'RC1', inheritedRead: true, actor: actor }));
  } finally {
    if (permission && permission.id) phase0DriveRequest_('delete',
      '/files/' + folder + '/permissions/' + permission.id);
  }
  let removed = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) Utilities.sleep(3000);
    if (!cisamCommitteeHasFileAccess_(file, actor)) { removed = true; break; }
  }
  if (!removed) throw new Error('La baja heredada no se confirmó.');
  console.log(JSON.stringify({ rc: 'RC1', inheritedRead: false, restored: true,
    fileId: file, folderId: folder }));
}
