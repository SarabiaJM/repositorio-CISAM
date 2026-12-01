/** Adaptador directo exclusivo del menú vinculado a la copia ficticia. */
function cisamBatchUpdate_(spreadsheetId, requests) {
  const book = cisamSpreadsheet_();
  if (spreadsheetId !== PHASE1_FULL_MENU_BOOK || spreadsheetId !== book.getId()) {
    throw new Error('Destino fuera de la copia ficticia.');
  }
  cisamRequireMenuWriteMode_(book);
  if (typeof Sheets === 'undefined' || !Sheets.Spreadsheets) {
    throw new Error('Falta habilitar Sheets API en el proyecto del menú ficticio.');
  }
  const allowed = [CISAM_CFG.SHEETS.MASTER, CISAM_CFG.SHEETS.REQUESTS, CISAM_CFG.SHEETS.HISTORY]
    .map(function (name) { return book.getSheetByName(name).getSheetId(); });
  if (!Array.isArray(requests) || !requests.length || requests.some(function (request) {
    return !request.updateCells || allowed.indexOf(request.updateCells.range.sheetId) === -1 ||
      request.updateCells.range.startRowIndex < 1;
  })) throw new Error('El lote contiene instrucciones fuera del ensayo.');
  try {
    const result = Sheets.Spreadsheets.batchUpdate({ requests: requests }, spreadsheetId);
    if (!result || result.spreadsheetId !== spreadsheetId ||
        !Array.isArray(result.replies) || result.replies.length !== requests.length) {
      throw new Error('Respuesta inesperada de Sheets API.');
    }
    console.log(JSON.stringify({ method: 'Sheets.Spreadsheets.batchUpdate',
      spreadsheetId: spreadsheetId, requests: requests.length, replies: result.replies.length }));
  } catch (error) {
    throw new Error('No se confirmó la respuesta de Sheets API. Compruebe el expediente y el historial antes de repetir: ' +
      error.message);
  }
}

/** Diagnóstico de solo lectura antes de resolver desde Sheets. */
function comprobarAccesoDirectoSheetsApiFicticio() {
  const book = cisamSpreadsheet_();
  if (typeof Sheets === 'undefined' || !Sheets.Spreadsheets) {
    throw new Error('Sheets API todavía no está habilitada en este proyecto.');
  }
  const result = Sheets.Spreadsheets.get(book.getId(), { fields: 'spreadsheetId' });
  if (result.spreadsheetId !== PHASE1_FULL_MENU_BOOK) throw new Error('Destino inesperado.');
  console.log('Acceso directo a Sheets API confirmado en la copia ficticia.');
}
