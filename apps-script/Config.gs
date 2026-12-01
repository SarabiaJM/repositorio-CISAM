/** Servicios de Apps Script del paquete CISAM. Requiere CisamSchema.gs. */
function cisamSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(CISAM_CFG.PROPERTIES.SPREADSHEET_ID);
  if (id) return SpreadsheetApp.openById(id);
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('No se ha configurado el ID del libro CISAM. Ejecute inicializarConfiguracionCisam().');
  return active;
}

function cisamForm_() {
  const id = PropertiesService.getScriptProperties().getProperty(CISAM_CFG.PROPERTIES.FORM_ID);
  if (!id) throw new Error('No se ha configurado el ID del formulario CISAM. Ejecute inicializarConfiguracionCisam().');
  return FormApp.openById(id);
}

function cisamHeaderMap_(sheet, requiredHeaders) {
  const width = Math.max(sheet.getLastColumn(), requiredHeaders.length);
  const raw = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
  const columns = {};
  const duplicates = [];
  raw.forEach(function (header, index) {
    const key = normalizeCisamHeader_(header);
    if (!key) return;
    if (columns[key]) duplicates.push(key);
    columns[key] = index + 1;
  });
  const missing = requiredHeaders.filter(function (header) { return !columns[normalizeCisamHeader_(header)]; });
  if (duplicates.length || missing.length) {
    throw new Error('Encabezados no válidos en "' + sheet.getName() + '". Faltan: ' + (missing.join(', ') || 'ninguno') + '. Duplicados: ' + (duplicates.join(', ') || 'ninguno') + '.');
  }
  return {
    headers: raw,
    column: function (header) { return columns[normalizeCisamHeader_(header)]; }
  };
}

function cisamNextDataRow_(sheet, keyColumn) {
  const last = Math.max(sheet.getLastRow(), 1);
  if (last < 2) return 2;
  const values = sheet.getRange(2, keyColumn, last - 1, 1).getDisplayValues();
  let lastNonEmpty = 0;
  values.forEach(function (row, index) {
    if (normalizeCisamHeader_(row[0])) lastNonEmpty = index + 1;
  });
  return lastNonEmpty + 2;
}




function cisamBatchUpdate_(spreadsheetId, requests) {
  if (typeof Sheets === 'undefined' || !Sheets.Spreadsheets) {
    throw new Error('Debe habilitarse el servicio avanzado Google Sheets API en el proyecto de Apps Script.');
  }
  if (!requests.length) return;
  Sheets.Spreadsheets.batchUpdate({ requests: requests }, spreadsheetId);
}

function cisamEnsureRows_(sheet, requiredLastRow) {
  if (requiredLastRow > sheet.getMaxRows()) {
    sheet.insertRowsAfter(sheet.getMaxRows(), requiredLastRow - sheet.getMaxRows());
  }
}
