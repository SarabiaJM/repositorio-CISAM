/** Integración RC1 con un formulario creado por esta aplicación. */
const CISAM_RC_FORM_TITLE = 'CISAM RC1 - selector ficticio sin respuestas';

function cisamRcFormsRequest_(method, suffix, body) {
  const options = { method: method, muteHttpExceptions: true, contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      'X-Goog-User-Project': 'cisam-rc1-pruebas-forms' } };
  if (body !== undefined) options.payload = JSON.stringify(body);
  const response = UrlFetchApp.fetch('https://forms.googleapis.com/v1/forms' + suffix, options);
  const status = response.getResponseCode();
  const result = JSON.parse(response.getContentText());
  if (status < 200 || status >= 300) {
    throw new Error('Forms HTTP ' + status + ': ' + (result.error && result.error.message || 'Respuesta inesperada'));
  }
  return result;
}

function prepararFormularioCandidataRc1() {
  cisamRcSource_();
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('CISAM_RC1_FORM_ID');
  if (!id) {
    const form = cisamRcFormsRequest_('post', '?unpublished=true',
      { info: { title: CISAM_RC_FORM_TITLE } });
    id = form.formId;
    if (!id) throw new Error('No se confirmó la creación del formulario ficticio.');
    props.setProperty('CISAM_RC1_FORM_ID', id);
  }
  sincronizarFormularioCandidataRc1();
}

/** Recalcula ambos selectores desde las iniciativas aprobadas y publicadas. */
function sincronizarFormularioCandidataRc1() {
  const book = cisamRcSource_();
  const id = PropertiesService.getScriptProperties().getProperty('CISAM_RC1_FORM_ID');
  if (!id) throw new Error('Falta el formulario RC1.');
  const file = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '?fields=id,name,mimeType,trashed');
  if (file.id !== id || file.name !== CISAM_RC_FORM_TITLE || file.trashed ||
      file.mimeType !== 'application/vnd.google-apps.form') throw new Error('Formulario ficticio inesperado.');
  const form = cisamRcFormsRequest_('get', '/' + encodeURIComponent(id));
  const headers = cisamCommitteeValues_(book, CISAM_CFG.SHEETS.MASTER + '!1:1')[0];
  const map = cisamDecisionHeaderMap_(headers, CISAM_CFG.MASTER_HEADERS);
  const rows = cisamCommitteeValues_(book, CISAM_CFG.SHEETS.MASTER + '!A2:' +
    cisamCommitteeColumnLetter_(headers.length));
  const options = rows.filter(function (row) {
    return row[map.column('Estado') - 1] === 'Aprobada' && row[map.column('Publicar') - 1] === 'Sí';
  }).map(function (row) {
    return { value: ['ID', 'Nombre de la Actividad / Acción / Iniciativa', 'Universidad']
      .map(function (name) { return cisamText_(row[map.column(name) - 1]); }).join(' — ') };
  }).sort(function (left, right) { return left.value.localeCompare(right.value, 'es', { numeric: true }); });
  const titles = ['Iniciativa para proponer cambios', 'Iniciativa para solicitar archivo'];
  const items = form.items || [];
  let nextIndex = items.length;
  const requests = titles.map(function (title) {
    const matches = items.filter(function (item) { return item.title === title; });
    if (matches.length > 1) throw new Error('Selector ficticio duplicado.');
    const item = { title: title, questionItem: { question: {
      required: true, choiceQuestion: { type: 'DROP_DOWN',
        options: options.length ? options : [{ value: 'No hay iniciativas disponibles' }] }
    } } };
    if (!matches.length) return { createItem: { item: item, location: { index: nextIndex++ } } };
    item.itemId = matches[0].itemId;
    item.questionItem.question.questionId = matches[0].questionItem.question.questionId;
    return { updateItem: { item: item, location: { index: items.indexOf(matches[0]) },
      updateMask: 'title,questionItem' } };
  });
  cisamRcFormsRequest_('post', '/' + encodeURIComponent(id) + ':batchUpdate', {
    requests: requests, writeControl: { requiredRevisionId: form.revisionId }
  });
  const after = cisamRcFormsRequest_('get', '/' + encodeURIComponent(id));
  titles.forEach(function (title) {
    const item = (after.items || []).find(function (entry) { return entry.title === title; });
    const actual = item && item.questionItem.question.choiceQuestion.options;
    const expected = options.length ? options : [{ value: 'No hay iniciativas disponibles' }];
    if (!actual || JSON.stringify(actual.map(function (option) { return option.value; })) !==
        JSON.stringify(expected.map(function (option) { return option.value; }))) {
      throw new Error('Selector no conciliado.');
    }
  });
  console.log(JSON.stringify({ rc: 'RC1', formId: id, options: options.length, synced: true }));
  return { synced: true, count: options.length };
}
