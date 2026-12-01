/** Libro de integración con el esquema CISAM y datos enteramente ficticios. */
const PHASE0_CISAM_FIXTURE_PROPERTY = 'PHASE0_CISAM_FIXTURE_ID';
const PHASE0_CISAM_FIXTURE_TITLE = 'CISAM fase 0 - esquema y expedientes ficticios';
const PHASE0_CISAM_FIXTURE_OWNER = 'jsarabia@umh.es';
const PHASE0_CISAM_FIXTURE_UNIT_VA_HEADERS = [
  'Vicerectorat / Unitat Funcional Dependent [VA]',
  'Denominació de la Unitat Tècnica, Gestora o Administrativa [VA]'
];
const PHASE0_CISAM_FIXTURE_MASTER_HEADERS = [
  'ID', 'Universidad', 'Vicerrectorado/Unidad Funcional Dependiente',
  'Denominación Unidad Técnica, Gestora o Administrativa', 'Correo electrónico de contacto',
  'Teléfono de contacto', 'Nombre de la Actividad / Acción / Iniciativa',
  'Descripción de la Actividad / Acción / Iniciativa (máx. 250 palabras)',
  'Dirección Web / URL Específica', 'Ámbito de Actuación', 'Tipo de Actividad',
  'Temporalidad', 'Financiación', 'Coste de la actuación', 'Población destinataria',
  'Espacio de realización', "Nom de l'activitat / acció / iniciativa [VA]",
  "Descripció de l'Activitat / Acció / Iniciativa [VA]", 'Adreça web / URL específica [VA]',
  'Estado', 'Publicar', 'Fecha_alta', 'Fecha_última_revisión',
  'Responsable_revisión', 'Observaciones_revisión'
].concat(PHASE0_CISAM_FIXTURE_UNIT_VA_HEADERS);
const PHASE0_CISAM_FIXTURE_REQUEST_BASE_HEADERS = [
  'ID de solicitud', 'ID único de respuesta', 'Fecha de solicitud',
  'Correo de la persona solicitante', 'ID CISAM afectado',
  'Identificación completa de la iniciativa seleccionada', 'Justificación',
  'Campos que desea modificar'
];
const PHASE0_CISAM_FIXTURE_REQUEST_END_HEADERS = [
  'Estado de la solicitud', 'Validación', 'Fecha de revisión', 'Revisor',
  'Motivo o comentarios de resolución'
];
const PHASE0_CISAM_FIXTURE_EDITABLE_HEADERS =
  PHASE0_CISAM_FIXTURE_MASTER_HEADERS.slice(1, 19)
    .concat(PHASE0_CISAM_FIXTURE_UNIT_VA_HEADERS);
const PHASE0_CISAM_FIXTURE_REQUEST_HEADERS =
  PHASE0_CISAM_FIXTURE_REQUEST_BASE_HEADERS
    .concat(PHASE0_CISAM_FIXTURE_EDITABLE_HEADERS.map(function (header) {
      return 'Propuesta — ' + header;
    }))
    .concat(PHASE0_CISAM_FIXTURE_REQUEST_END_HEADERS);
const PHASE0_CISAM_FIXTURE_HISTORY_HEADERS = [
  'ID de cambio', 'ID de solicitud', 'ID CISAM', 'Fecha de aplicación',
  'Revisor', 'Campo', 'Valor anterior', 'Valor nuevo'
];
const PHASE0_CISAM_FIXTURE_PROCESSING_HEADERS = [
  'ID único de respuesta de Google Forms', 'Fecha de procesamiento',
  'Tipo de solicitud', 'ID CISAM o ID de solicitud', 'Resultado', 'Mensaje de error'
];

function phase0FixtureSpecification_() {
  const masterPending = new Array(PHASE0_CISAM_FIXTURE_MASTER_HEADERS.length).fill('');
  const masterPublished = new Array(PHASE0_CISAM_FIXTURE_MASTER_HEADERS.length).fill('');
  function set(row, headers, name, value) { row[headers.indexOf(name)] = value; }
  [
    [masterPending, 'CISAM-900001', 'Programa ficticio de acompañamiento',
      'Pendiente', 'No', 'Actividad inventada para probar la aprobación.'],
    [masterPublished, 'CISAM-900002', 'Taller ficticio de bienestar',
      'Aprobada', 'Sí', 'Descripción anterior inventada.']
  ].forEach(function (entry) {
    set(entry[0], PHASE0_CISAM_FIXTURE_MASTER_HEADERS, 'ID', entry[1]);
    set(entry[0], PHASE0_CISAM_FIXTURE_MASTER_HEADERS, 'Universidad', 'Universidad Ficticia');
    set(entry[0], PHASE0_CISAM_FIXTURE_MASTER_HEADERS,
      'Nombre de la Actividad / Acción / Iniciativa', entry[2]);
    set(entry[0], PHASE0_CISAM_FIXTURE_MASTER_HEADERS,
      'Descripción de la Actividad / Acción / Iniciativa (máx. 250 palabras)', entry[5]);
    set(entry[0], PHASE0_CISAM_FIXTURE_MASTER_HEADERS, 'Estado', entry[3]);
    set(entry[0], PHASE0_CISAM_FIXTURE_MASTER_HEADERS, 'Publicar', entry[4]);
  });
  const request = new Array(PHASE0_CISAM_FIXTURE_REQUEST_HEADERS.length).fill('');
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 'ID de solicitud', 'SOL-900001');
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 'ID único de respuesta', 'FORM-TEST-001');
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 'Fecha de solicitud', '2026-10-04 12:00:00');
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS,
    'Correo de la persona solicitante', 'solicitante@example.invalid');
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 'ID CISAM afectado', 'CISAM-900002');
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS,
    'Identificación completa de la iniciativa seleccionada',
    'CISAM-900002 — Taller ficticio de bienestar — Universidad Ficticia');
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 'Justificación',
    'Actualización de ejemplo sin datos reales.');
  const description = 'Descripción de la Actividad / Acción / Iniciativa (máx. 250 palabras)';
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 'Campos que desea modificar', description);
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 'Propuesta — ' + description,
    'Descripción nueva inventada.');
  set(request, PHASE0_CISAM_FIXTURE_REQUEST_HEADERS, 'Estado de la solicitud', 'Pendiente');
  return [
    { name: 'INICIATIVAS', headers: PHASE0_CISAM_FIXTURE_MASTER_HEADERS,
      rows: [masterPending, masterPublished] },
    { name: 'SOLICITUDES_CAMBIO', headers: PHASE0_CISAM_FIXTURE_REQUEST_HEADERS,
      rows: [request] },
    { name: 'HISTORIAL_CAMBIOS', headers: PHASE0_CISAM_FIXTURE_HISTORY_HEADERS, rows: [] },
    { name: 'REGISTRO_PROCESAMIENTO', headers: PHASE0_CISAM_FIXTURE_PROCESSING_HEADERS, rows: [] }
  ];
}

/** Ejecutar desde el proyecto aislado con la cuenta propietaria. No comparte el libro. */
function phase0PrepareCisamFixture() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const spec = phase0FixtureSpecification_();
    let id = props.getProperty(PHASE0_CISAM_FIXTURE_PROPERTY);
    if (!id) {
      const created = phase0SheetsRequest_('post', '/spreadsheets', {
        properties: { title: PHASE0_CISAM_FIXTURE_TITLE },
        sheets: spec.map(function (item) { return { properties: {
          title: item.name, gridProperties: {
            rowCount: 100, columnCount: item.headers.length, frozenRowCount: 1
          }
        } }; })
      });
      id = created.spreadsheetId;
      if (!id || created.properties.title !== PHASE0_CISAM_FIXTURE_TITLE) {
        throw new Error('No se pudo verificar la creación del libro ficticio.');
      }
      props.setProperty(PHASE0_CISAM_FIXTURE_PROPERTY, id);
    }
    phase0CheckedCisamFixture_(id, spec, false);
    spec.forEach(function (item) {
      const range = item.name + '!A1:' + phase0FixtureColumn_(item.headers.length) +
        (item.rows.length + 1);
      const current = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
        '/values/' + encodeURIComponent(range));
      if (!current.values || !current.values.length) {
        phase0SheetsRequest_('put', '/spreadsheets/' + encodeURIComponent(id) +
          '/values/' + encodeURIComponent(range) + '?valueInputOption=RAW', {
            range: range, majorDimension: 'ROWS', values: [item.headers].concat(item.rows)
          });
      }
    });
    phase0FormatCisamFixture_(id, spec);
    phase0CheckedCisamFixture_(id, spec, true);
    console.log('Libro ficticio preparado y verificado: ' + id);
  } finally { lock.releaseLock(); }
}

function phase0FixtureColumn_(number) {
  let result = '';
  while (number > 0) {
    number--;
    result = String.fromCharCode(65 + number % 26) + result;
    number = Math.floor(number / 26);
  }
  return result;
}

function phase0FormatCisamFixture_(id, spec) {
  const metadata = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '?fields=sheets(properties(title,sheetId))');
  const requests = [];
  spec.forEach(function (item) {
    const sheet = metadata.sheets.find(function (candidate) {
      return candidate.properties.title === item.name;
    });
    if (!sheet) throw new Error('Falta una pestaña del libro ficticio.');
    const sheetId = sheet.properties.sheetId;
    requests.push({ repeatCell: {
      range: { sheetId: sheetId, startRowIndex: 0, endRowIndex: 1,
        startColumnIndex: 0, endColumnIndex: item.headers.length },
      cell: { userEnteredFormat: { backgroundColor: { red: 0.87, green: 0.92, blue: 0.98 },
        textFormat: { bold: true }, wrapStrategy: 'WRAP', verticalAlignment: 'MIDDLE' } },
      fields: 'userEnteredFormat(backgroundColor,textFormat,wrapStrategy,verticalAlignment)'
    } });
    requests.push({ updateDimensionProperties: {
      range: { sheetId: sheetId, dimension: 'ROWS', startIndex: 0, endIndex: 1 },
      properties: { pixelSize: 58 }, fields: 'pixelSize'
    } });
    requests.push({ updateDimensionProperties: {
      range: { sheetId: sheetId, dimension: 'COLUMNS',
        startIndex: 0, endIndex: item.headers.length },
      properties: { pixelSize: 185 }, fields: 'pixelSize'
    } });
    if (item.rows.length) {
      requests.push({ repeatCell: {
        range: { sheetId: sheetId, startRowIndex: 1,
          endRowIndex: item.rows.length + 1, startColumnIndex: 0,
          endColumnIndex: item.headers.length },
        cell: { userEnteredFormat: { wrapStrategy: 'WRAP', verticalAlignment: 'TOP' } },
        fields: 'userEnteredFormat(wrapStrategy,verticalAlignment)'
      } });
      requests.push({ updateDimensionProperties: {
        range: { sheetId: sheetId, dimension: 'ROWS', startIndex: 1,
          endIndex: item.rows.length + 1 },
        properties: { pixelSize: 68 }, fields: 'pixelSize'
      } });
    }
    item.headers.forEach(function (header, index) {
      if (header.length > 32) requests.push({ updateDimensionProperties: {
        range: { sheetId: sheetId, dimension: 'COLUMNS',
          startIndex: index, endIndex: index + 1 },
        properties: { pixelSize: 300 }, fields: 'pixelSize'
      } });
    });
  });
  phase0SheetsRequest_('post', '/spreadsheets/' + encodeURIComponent(id) + ':batchUpdate',
    { requests: requests });
}

function phase0CheckedCisamFixture_(id, spec, checkRows) {
  const file = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '?fields=id,name,mimeType,trashed,owners(emailAddress),parents');
  if (file.id !== id || file.name !== PHASE0_CISAM_FIXTURE_TITLE ||
      file.mimeType !== 'application/vnd.google-apps.spreadsheet' || file.trashed ||
      !file.owners || file.owners.length !== 1 ||
      String(file.owners[0].emailAddress).toLowerCase() !== PHASE0_CISAM_FIXTURE_OWNER) {
    throw new Error('El libro ficticio no coincide con el archivo esperado.');
  }
  const permissions = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '/permissions?fields=nextPageToken,permissions(type,role,emailAddress)&pageSize=100');
  if (permissions.nextPageToken || !permissions.permissions ||
      !permissions.permissions.some(function (permission) {
        return permission.type === 'user' && permission.role === 'owner' &&
          String(permission.emailAddress).toLowerCase() === PHASE0_CISAM_FIXTURE_OWNER;
      }) || permissions.permissions.some(function (permission) {
        const email = String(permission.emailAddress || '').toLowerCase();
        return permission.type !== 'user' || !(
          email === PHASE0_CISAM_FIXTURE_OWNER && permission.role === 'owner' ||
          email === 'j.sarabia.marin@gmail.com' && permission.role === 'reader');
      })) {
    throw new Error('El libro ficticio tiene permisos no previstos.');
  }
  const metadata = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
    '?fields=spreadsheetId,properties(title),sheets(properties(title,gridProperties(columnCount)))');
  if (metadata.spreadsheetId !== id || metadata.properties.title !== PHASE0_CISAM_FIXTURE_TITLE ||
      !metadata.sheets || metadata.sheets.some(function (sheet) {
        return spec.map(function (item) { return item.name; })
          .concat('OPERACIONES_CISAM').indexOf(sheet.properties.title) === -1;
      }) ||
      spec.some(function (item) { return !metadata.sheets.some(function (sheet) {
        return sheet.properties.title === item.name &&
          sheet.properties.gridProperties.columnCount === item.headers.length;
      }); })) throw new Error('Las pestañas del libro ficticio no coinciden.');
  if (checkRows) spec.forEach(function (item) {
    const range = item.name + '!A1:' + phase0FixtureColumn_(item.headers.length) +
      (item.rows.length + 1);
    const result = phase0SheetsRequest_('get', '/spreadsheets/' + encodeURIComponent(id) +
      '/values/' + encodeURIComponent(range) + '?valueRenderOption=UNFORMATTED_VALUE');
    const expected = [item.headers].concat(item.rows);
    const actual = result.values || [];
    if (actual.length !== expected.length || expected.some(function (row, i) {
      return row.some(function (value, j) { return String(actual[i][j] || '') !== String(value); });
    })) throw new Error('El contenido de ' + item.name + ' no coincide con el ensayo ficticio.');
  });
  return id;
}
