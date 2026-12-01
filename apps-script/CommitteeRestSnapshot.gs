/** Lector por ID para el futuro backend con drive.file; el ID del libro viene de propiedades privadas. */
const CISAM_COMMITTEE_SOURCE_PROPERTY = 'CISAM_COMMITTEE_SOURCE_ID';
const CISAM_COMMITTEE_SOURCE_TITLE_PROPERTY = 'CISAM_COMMITTEE_SOURCE_TITLE';
const CISAM_COMMITTEE_SOURCE_OWNER_PROPERTY = 'CISAM_COMMITTEE_SOURCE_OWNER';

function cisamCommitteeSourceId_() {
  const id = PropertiesService.getScriptProperties().getProperty(CISAM_COMMITTEE_SOURCE_PROPERTY);
  if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) {
    throw new Error('No se ha configurado el libro de expedientes del comité.');
  }
  return id;
}

/** Fija ID, nombre y propietaria de la copia antes de permitir cualquier resolución. */
function cisamCommitteeVerifySource_() {
  const props = PropertiesService.getScriptProperties();
  const id = cisamCommitteeSourceId_();
  const title = props.getProperty(CISAM_COMMITTEE_SOURCE_TITLE_PROPERTY);
  const owner = cisamText_(props.getProperty(CISAM_COMMITTEE_SOURCE_OWNER_PROPERTY)).toLowerCase();
  if (!title || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) {
    throw new Error('Faltan el nombre o la propietaria esperados de la copia.');
  }
  const file = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '?fields=id,name,mimeType,trashed,owners(emailAddress)');
  if (file.id !== id || file.name !== title || file.trashed ||
      file.mimeType !== 'application/vnd.google-apps.spreadsheet' ||
      !Array.isArray(file.owners) || file.owners.length !== 1 ||
      cisamText_(file.owners[0].emailAddress).toLowerCase() !== owner) {
    throw new Error('El libro configurado no coincide con la copia prevista.');
  }
  return id;
}

/** Drive devuelve también los permisos individuales heredados de carpetas. */
function cisamCommitteeHasSourceAccess_(actor) {
  return cisamCommitteeHasFileAccess_(cisamCommitteeSourceId_(), actor);
}

/** Un permiso de grupo no acredita por sí solo la pertenencia de una persona. */
function cisamCommitteeHasFileAccess_(id, actor) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(actor || '')) return false;
  const visited = new Set();
  let pageToken = '';
  do {
    if (visited.has(pageToken)) throw new Error('Paginación de permisos repetida.');
    visited.add(pageToken);
    const response = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
      '/permissions?fields=nextPageToken,permissions(type,role,emailAddress,deleted)&pageSize=100' +
      (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''));
    if (!Array.isArray(response.permissions)) throw new Error('No se pudieron comprobar los permisos.');
    if (response.permissions.some(function (permission) {
      return permission.type === 'user' && !permission.deleted &&
        cisamText_(permission.emailAddress).toLowerCase() === actor.toLowerCase() &&
        ['owner', 'organizer', 'fileOrganizer', 'writer', 'commenter', 'reader'].indexOf(permission.role) !== -1;
    })) return true;
    pageToken = response.nextPageToken || '';
  } while (pageToken);
  return false;
}

function cisamCommitteeColumnLetter_(number) {
  let result = '';
  while (number > 0) {
    number--;
    result = String.fromCharCode(65 + number % 26) + result;
    number = Math.floor(number / 26);
  }
  return result;
}

function cisamCommitteeValues_(bookId, range) {
  const response = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(bookId) +
    '/values/' + encodeURIComponent(range) + '?valueRenderOption=FORMATTED_VALUE');
  return response.values || [];
}

function cisamCommitteeReadRowById_(bookId, sheetName, requiredHeaders, idHeader, id) {
  const headers = (cisamCommitteeValues_(bookId, sheetName + '!1:1')[0] || []).map(cisamText_);
  const normalized = headers.map(normalizeCisamHeader_);
  if (requiredHeaders.some(function (header) {
    return normalized.indexOf(normalizeCisamHeader_(header)) === -1;
  }) || normalized.filter(Boolean).some(function (header, index, all) {
    return all.indexOf(header) !== index;
  })) throw new Error('Encabezados no válidos en ' + sheetName + '.');
  const idIndex = normalized.indexOf(normalizeCisamHeader_(idHeader));
  const column = cisamCommitteeColumnLetter_(idIndex + 1);
  const ids = cisamCommitteeValues_(bookId, sheetName + '!' + column + '2:' + column);
  const matches = [];
  ids.forEach(function (entry, index) {
    if (normalizeCisamHeader_(entry[0]).toUpperCase() === id) matches.push(index + 2);
  });
  if (matches.length !== 1) {
    throw new Error('El ID ' + id + ' debe existir una sola vez en ' + sheetName +
      '; encontrados: ' + matches.length + '.');
  }
  const rowNumber = matches[0];
  const lastColumn = cisamCommitteeColumnLetter_(headers.length);
  const values = cisamCommitteeValues_(bookId,
    sheetName + '!A' + rowNumber + ':' + lastColumn + rowNumber)[0] || [];
  return { headers: headers, rowNumber: rowNumber, row: headers.map(function (_, index) {
    return cisamText_(values[index]);
  }) };
}

/** Proporciona a la conciliación filas completas del libro configurado, sin confiar en filas del navegador. */
function cisamCommitteeReadSnapshotRest_(record) {
  const bookId = cisamCommitteeSourceId_();
  if (/^CISAM-\d+$/.test(record.caseId)) {
    return cisamCommitteeReadRowById_(bookId, CISAM_CFG.SHEETS.MASTER,
      CISAM_CFG.MASTER_HEADERS, 'ID', record.caseId);
  }
  if (/^CAMBIO-\d+$/.test(record.caseId)) {
    const request = cisamCommitteeReadRowById_(bookId, CISAM_CFG.SHEETS.REQUESTS,
      cisamRequestHeaders_(), 'ID de solicitud', record.caseId);
    const masterId = normalizeCisamHeader_(request.row[
      request.headers.indexOf('ID CISAM afectado')]).toUpperCase();
    if (!/^CISAM-\d+$/.test(masterId)) throw new Error('La solicitud no tiene un ID CISAM válido.');
    const master = cisamCommitteeReadRowById_(bookId, CISAM_CFG.SHEETS.MASTER,
      CISAM_CFG.MASTER_HEADERS, 'ID', masterId);
    return { headers: request.headers, rowNumber: request.rowNumber, row: request.row,
      masterHeaders: master.headers, masterRowNumber: master.rowNumber,
      masterRow: master.row };
  }
  throw new Error('ID de expediente no válido.');
}
