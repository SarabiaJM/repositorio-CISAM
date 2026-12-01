/** Consultas acotadas al libro de ensayo creado por la aplicación. */
function phase0FixtureIdForAccess_() {
  const id = PropertiesService.getScriptProperties().getProperty(PHASE0_CISAM_FIXTURE_PROPERTY);
  if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new Error('Falta el libro ficticio.');
  const file = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '?fields=id,name,mimeType,trashed,owners(emailAddress)');
  if (file.id !== id || file.name !== PHASE0_CISAM_FIXTURE_TITLE ||
      file.mimeType !== 'application/vnd.google-apps.spreadsheet' || file.trashed ||
      !file.owners || file.owners.length !== 1 ||
      String(file.owners[0].emailAddress).toLowerCase() !== PHASE0_CISAM_FIXTURE_OWNER) {
    throw new Error('El libro ficticio no coincide con el archivo esperado.');
  }
  const metadata = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '?fields=spreadsheetId,properties(title),sheets(properties(title,gridProperties(columnCount)))');
  const spec = phase0FixtureSpecification_();
  if (metadata.spreadsheetId !== id || metadata.properties.title !== PHASE0_CISAM_FIXTURE_TITLE ||
      !metadata.sheets || spec.some(function (item) { return !metadata.sheets.some(function (sheet) {
        return sheet.properties.title === item.name &&
          sheet.properties.gridProperties.columnCount === item.headers.length;
      }); })) throw new Error('La estructura del libro ficticio no coincide.');
  return id;
}

function phase0FixturePermissions_() {
  const id = phase0FixtureIdForAccess_();
  const result = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '/permissions?fields=nextPageToken,permissions(type,role,emailAddress)&pageSize=100');
  if (result.nextPageToken || !(result.permissions || []).length ||
      result.permissions.some(function (permission) {
        return permission.type !== 'user' ||
          PHASE0_ROLE_TARGETS.indexOf(String(permission.emailAddress || '').toLowerCase()) === -1;
      })) throw new Error('El libro ficticio tiene permisos no previstos.');
  return result.permissions;
}

function phase0HasFixtureAccess_(actor) {
  if (PHASE0_ROLE_TARGETS.indexOf(actor) === -1) return false;
  return phase0FixturePermissions_().some(function (permission) {
    return String(permission.emailAddress || '').toLowerCase() === actor &&
      ['owner', 'reader', 'writer'].indexOf(permission.role) !== -1;
  });
}

function phase0FixtureReadRows_(id, name, headers, lastRow) {
  const range = name + '!A1:' + phase0FixtureColumn_(headers.length) + lastRow;
  const response = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '/values/' + encodeURIComponent(range) + '?valueRenderOption=UNFORMATTED_VALUE');
  const values = response.values || [];
  if (!values[0] || headers.some(function (header, index) { return values[0][index] !== header; })) {
    throw new Error('Los encabezados de ' + name + ' han cambiado.');
  }
  return values.slice(1);
}

function phase0ListCisamFixture_(actor) {
  if (!phase0HasFixtureAccess_(actor)) throw new Error('Sin permiso de consulta del libro ficticio.');
  const id = phase0FixtureIdForAccess_();
  const initiatives = phase0FixtureReadRows_(id, 'INICIATIVAS',
    PHASE0_CISAM_FIXTURE_MASTER_HEADERS, 3);
  const requests = phase0FixtureReadRows_(id, 'SOLICITUDES_CAMBIO',
    PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 2);
  if (initiatives.length !== 2 || initiatives[0][0] !== 'CISAM-900001' ||
      initiatives[1][0] !== 'CISAM-900002' || requests.length !== 1 ||
      requests[0][0] !== 'SOL-900001') throw new Error('Los expedientes de ensayo no coinciden.');
  const index = function (headers, name) { return headers.indexOf(name); };
  return { ok: true, actor: actor,
    initiatives: initiatives.map(function (row) { return {
      id: row[0], name: row[index(PHASE0_CISAM_FIXTURE_MASTER_HEADERS,
        'Nombre de la Actividad / Acción / Iniciativa')],
      status: row[index(PHASE0_CISAM_FIXTURE_MASTER_HEADERS, 'Estado')],
      publish: row[index(PHASE0_CISAM_FIXTURE_MASTER_HEADERS, 'Publicar')]
    }; }),
    requests: [{ id: requests[0][0], initiativeId: requests[0][4],
      status: requests[0][index(PHASE0_CISAM_FIXTURE_REQUEST_HEADERS,
        'Estado de la solicitud')] }]
  };
}
