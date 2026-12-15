/** Solo para el proyecto de copia. Nunca copiar a producción. */
function cisamAutoFieldsTestTargets_() {
  const book = cisamSpreadsheet_(), form = cisamForm_();
  if (book.getId() !== '19R2iTYptX0rsHfKMyixBDAMtVenfTJxmdGsjp0PpQMI' ||
      form.getId() !== '1Istw918GjftoMZSNNoIX1-v806R2qNfG8qwBExzn-uQ') throw new Error('Solo copia');
  return { book: book, form: form };
}
function hashPruebaCampos_(value) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(value)));
}
function cisamAutoFieldsResponseHash_(response) {
  return hashPruebaCampos_(response.getItemResponses().map(function (answer) {
    return [answer.getItem().getId(), answer.getResponse()];
  }).sort(function (a, b) { return a[0] - b[0]; }));
}
function prepararPruebaCamposDesdeInterfaz() {
  const target = cisamAutoFieldsTestTargets_(), book = target.book, form = target.form;
  const sheets = [CISAM_CFG.SHEETS.MASTER, CISAM_CFG.SHEETS.HISTORY, CISAM_CFG.SHEETS.REQUESTS]
    .map(function (name) {
      const values = book.getSheetByName(name).getDataRange().getValues();
      return { name: name, rows: values.length, cols: values[0].length, hash: hashPruebaCampos_(values) };
    });
  const responses = form.getResponses().map(function (response) {
    return { id: response.getId(), hash: cisamAutoFieldsResponseHash_(response) };
  });
  PropertiesService.getScriptProperties().setProperty('TEST_AUTO_FIELDS_BASELINE',
    JSON.stringify({ sheets: sheets, responses: responses }));
  console.log('BASELINE_PREPARADA: enviar una modificación real en la copia: vicerrectorado [ELIMINAR] y temporalidad Puntual.');
}
function verificarPruebaCamposDesdeInterfaz() {
  const target = cisamAutoFieldsTestTargets_(), book = target.book, form = target.form;
  const baseline = JSON.parse(PropertiesService.getScriptProperties().getProperty('TEST_AUTO_FIELDS_BASELINE'));
  const all = form.getResponses();
  const fresh = all.filter(function (response) {
    return !baseline.responses.some(function (old) { return old.id === response.getId(); });
  });
  if (fresh.length !== 1) throw new Error('Se esperaba una respuesta nueva.');
  const response = fresh[0];
  procesarEnvioFormulario({ response: response });
  const requests = book.getSheetByName(CISAM_CFG.SHEETS.REQUESTS), count = requests.getLastRow();
  procesarEnvioFormulario({ response: response });
  if (requests.getLastRow() !== count) throw new Error('Duplicado.');
  const map = cisamHeaderMap_(requests, cisamRequestHeaders_());
  // La API avanzada evita la caché de SpreadsheetApp tras la escritura atómica.
  const persisted = Sheets.Spreadsheets.Values.get(book.getId(), "'SOLICITUDES_CAMBIO'!A1:AH1000",
    { valueRenderOption: 'FORMATTED_VALUE' }).values || [];
  const row = persisted.filter(function (values) {
    return values[map.column('ID único de respuesta') - 1] === response.getId();
  })[0];
  if (!row) throw new Error('Sin solicitud.');
  const fields = splitCisamMulti_(row[map.column('Campos que desea modificar') - 1]);
  if (fields.length !== 2 || fields.indexOf(CISAM_FIELD_DEFS[1].header) < 0 ||
      fields.indexOf('Temporalidad') < 0) throw new Error('Campos incorrectos.');
  if (row[map.column('Propuesta — ' + CISAM_FIELD_DEFS[1].header) - 1] !== '[ELIMINAR]' ||
      row[map.column('Propuesta — Temporalidad') - 1] !== 'Puntual' ||
      row[map.column('Estado de la solicitud') - 1] !== 'Pendiente') throw new Error('Propuestas incorrectas.');
  baseline.sheets.forEach(function (sheet) {
    if (hashPruebaCampos_(book.getSheetByName(sheet.name).getRange(1, 1, sheet.rows, sheet.cols)
      .getValues()) !== sheet.hash) throw new Error('Alterado ' + sheet.name);
  });
  baseline.responses.forEach(function (old) {
    const previous = all.filter(function (item) { return item.getId() === old.id; })[0];
    if (!previous || cisamAutoFieldsResponseHash_(previous) !== old.hash) throw new Error('Respuesta histórica alterada.');
  });
  console.log(JSON.stringify({ ok: true, idempotencia: true, historicosConservados: true,
    maestraSinCambios: true, eliminar: true, temporalidad: true,
    requestId: row[map.column('ID de solicitud') - 1] }));
}
