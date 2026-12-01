/**
 * Menú y flujo administrativo de revisión de solicitudes de cambio.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('CISAM')
    .addItem('Aprobar y publicar iniciativa seleccionada', 'aprobarYPublicarIniciativaSeleccionada')
    .addItem('Archivar iniciativa seleccionada', 'archivarIniciativaSeleccionada')
    .addSeparator()
    .addItem('Aprobar solicitud seleccionada', 'aprobarSolicitudSeleccionada')
    .addItem('Rechazar solicitud seleccionada', 'rechazarSolicitudSeleccionada')
    .addSeparator()
    .addItem('Actualizar selector de iniciativas', 'actualizarSelectorIniciativas')
    .addItem('Comprobar configuración', 'comprobarConfiguracion')
    .addToUi();
}

function aprobarYPublicarIniciativaSeleccionada() {
  cisamResolverIniciativaSeleccionada_(CISAM_CFG.VALUES.APPROVED, CISAM_CFG.VALUES.YES);
}

function archivarIniciativaSeleccionada() {
  cisamResolverIniciativaSeleccionada_(CISAM_CFG.VALUES.ARCHIVED, CISAM_CFG.VALUES.NO);
}

function cisamResolverIniciativaSeleccionada_(newStatus, publishValue) {
  const ui = SpreadsheetApp.getUi();
  const context = cisamSelectedInitiative_();
  try {
    const master = context.sheet;
    const map = context.map;
    const values = master.getRange(context.row, 1, 1, master.getLastColumn()).getDisplayValues()[0];
    const id = normalizeCisamHeader_(values[map.column('ID') - 1]).toUpperCase();
    if (!/^CISAM-\d+$/.test(id) || cisamFindMasterRowById_(master, map, id) !== context.row) {
      throw new Error('La fila seleccionada no contiene un ID CISAM único y válido.');
    }
    const decision = cisamInitiativeTransition_(values, map, newStatus, publishValue);
    const isPublished = decision.isPublished;
    const name = decision.name;
    const university = decision.university;
    const action = newStatus === CISAM_CFG.VALUES.APPROVED ? 'Aprobar y publicar' : 'Archivar';
    const confirmation = ui.alert(
      action + ' ' + id,
      name + ' — ' + university + '\nSe establecerá Estado = ' + newStatus + ' y Publicar = ' + publishValue + '.' +
        (isPublished ? ' La iniciativa dejará de aparecer en la web y en el selector de cambios.' : '') + ' ¿Continuar?',
      ui.ButtonSet.YES_NO
    );
    if (confirmation !== ui.Button.YES) return;
    const reviewer = cisamReviewer_(ui);
    if (!reviewer) return;
    const notesAnswer = ui.prompt(
      'Observaciones de revisión',
      newStatus === CISAM_CFG.VALUES.ARCHIVED
        ? 'Indique el motivo obligatorio del archivo:'
        : 'Añada observaciones opcionales para la aprobación:',
      ui.ButtonSet.OK_CANCEL
    );
    if (notesAnswer.getSelectedButton() !== ui.Button.OK) return;
    const notes = notesAnswer.getResponseText().trim();
    if (newStatus === CISAM_CFG.VALUES.ARCHIVED && !notes) {
      throw new Error('El motivo del archivo es obligatorio.');
    }
    const outcome = cisamResolveInitiativeById_({ id: id, expectedRow: context.row,
      expectedValues: values, newStatus: newStatus, publishValue: publishValue,
      reviewer: reviewer, notes: notes });
    ui.alert('Iniciativa ' + id + ': Estado = ' + newStatus + ', Publicar = ' + publishValue + '.' +
      outcome.selectorMessage);
  } catch (error) {
    ui.alert('No se ha podido resolver la iniciativa', error.message, ui.ButtonSet.OK);
    throw error;
  }
}

/** Escritura común por ID. expectedValues proviene de la ficha leída en el servidor. */
function cisamResolveInitiativeById_(input) {
  const id = normalizeCisamHeader_(input.id).toUpperCase();
  if (!/^CISAM-\d+$/.test(id) || !Array.isArray(input.expectedValues)) {
    throw new Error('Faltan el ID o el estado previo de la iniciativa.');
  }
  const operationId = cisamReviewOperationId_(input);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const spreadsheet = cisamSpreadsheet_();
    cisamRequireMenuWriteMode_(spreadsheet);
    const master = spreadsheet.getSheetByName(CISAM_CFG.SHEETS.MASTER);
    const map = cisamHeaderMap_(master, CISAM_CFG.MASTER_HEADERS);
    const row = cisamFindMasterRowById_(master, map, id);
    const latest = master.getRange(row, 1, 1, master.getLastColumn()).getDisplayValues()[0];
    const changed = input.expectedRow && row !== input.expectedRow ||
      ['ID', 'Estado', 'Publicar', 'Observaciones_revisión'].concat(CISAM_CFG.PUBLIC_HEADERS)
        .some(function (header) {
          const index = map.column(header) - 1;
          return cisamText_(latest[index]) !== cisamText_(input.expectedValues[index]);
        });
    if (changed) {
      throw new Error('La iniciativa ha cambiado durante la revisión. Vuelva a seleccionarla y compruebe sus datos.');
    }
    const reviewedAt = cisamDateText_(new Date());
    const changes = cisamInitiativeDecisionChanges_(latest, map,
      input.newStatus, input.publishValue, input.reviewer, input.notes, reviewedAt, operationId);
    if (operationId) {
      input.beforeCommit({ operationId: operationId, caseId: id, decision: input.newStatus,
        reviewer: input.reviewer, reason: input.notes || '', before: latest.slice(),
        reviewedAt: reviewedAt });
    }
    cisamBatchUpdate_(spreadsheet.getId(), changes.map(function (change) {
      return cisamUpdateCellRequest_(master.getSheetId(), row,
        map.column(change.header), change.value);
    }));
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }

  let selectorMessage = '';
  try {
    actualizarSelectorIniciativas({ id: id,
      status: input.newStatus, publish: input.publishValue });
    selectorMessage = ' Selector del formulario actualizado.';
  } catch (selectorError) {
    selectorMessage = ' La resolución es válida, pero el selector no pudo actualizarse; se reintentará con el activador diario. Error: ' + selectorError.message;
  }
  return { id: id, status: input.newStatus, publish: input.publishValue,
    selectorMessage: selectorMessage };
}

/** Reglas sin interfaz, compartibles por el menú y una futura API. */


function cisamSelectedInitiative_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const configuredId = PropertiesService.getScriptProperties().getProperty(CISAM_CFG.PROPERTIES.SPREADSHEET_ID);
  if (!spreadsheet || spreadsheet.getId() !== configuredId) {
    throw new Error('Ejecute esta acción desde el libro configurado para CISAM.');
  }
  const sheet = spreadsheet.getActiveSheet();
  if (!sheet || sheet.getName() !== CISAM_CFG.SHEETS.MASTER) {
    throw new Error('Seleccione una fila de la hoja ' + CISAM_CFG.SHEETS.MASTER + '.');
  }
  const row = sheet.getActiveRange().getRow();
  if (row < 2) throw new Error('Seleccione una fila de datos, no el encabezado.');
  return { sheet: sheet, row: row, map: cisamHeaderMap_(sheet, CISAM_CFG.MASTER_HEADERS) };
}

function aprobarSolicitudSeleccionada() {
  const ui = SpreadsheetApp.getUi();
  const context = cisamSelectedRequest_();
  try {
    const requestValues = context.sheet.getRange(context.row, 1, 1, context.sheet.getLastColumn()).getDisplayValues()[0];
    const plan = cisamRequestReview_(requestValues, context.map, CISAM_CFG.VALUES.APPROVED);
    const isArchive = plan.requestType === CISAM_CFG.VALUES.REQUEST_ARCHIVE;

    const confirmation = ui.alert(
      'Aprobar ' + plan.requestId,
      (isArchive ? 'Se archivará ' + plan.cisamId + ' y dejará de publicarse.' :
        'Se aplicarán cambios exclusivamente en: ' + plan.selectedFields.join(', ') + '.') + ' ¿Continuar?',
      ui.ButtonSet.YES_NO
    );
    if (confirmation !== ui.Button.YES) return;
    const reviewer = cisamReviewer_(ui);
    if (!reviewer) return;
    const notesAnswer = ui.prompt('Observaciones de resolución', 'Añada observaciones opcionales para la aprobación:', ui.ButtonSet.OK_CANCEL);
    if (notesAnswer.getSelectedButton() !== ui.Button.OK) return;
    const outcome = cisamResolveRequestById_({ id: plan.requestId,
      expectedRow: context.row, expectedValues: requestValues,
      decision: CISAM_CFG.VALUES.APPROVED, reviewer: reviewer,
      reason: notesAnswer.getResponseText().trim() });
    ui.alert(isArchive ? 'Solicitud de archivo ' + plan.requestId + ' aprobada.' + outcome.selectorMessage :
      'Solicitud ' + plan.requestId + ' aprobada. Se han modificado efectivamente ' +
      outcome.changedCount + ' campos.' + outcome.selectorMessage);
  } catch (error) {
    ui.alert('No se ha podido aprobar la solicitud', error.message, ui.ButtonSet.OK);
    throw error;
  }
}

function rechazarSolicitudSeleccionada() {
  const ui = SpreadsheetApp.getUi();
  const context = cisamSelectedRequest_();
  try {
    const values = context.sheet.getRange(context.row, 1, 1, context.sheet.getLastColumn()).getDisplayValues()[0];
    const plan = cisamRequestReview_(values, context.map, CISAM_CFG.VALUES.REJECTED);
    const reasonAnswer = ui.prompt('Rechazar ' + plan.requestId, 'Indique el motivo obligatorio del rechazo:', ui.ButtonSet.OK_CANCEL);
    if (reasonAnswer.getSelectedButton() !== ui.Button.OK) return;
    const reason = reasonAnswer.getResponseText().trim();
    if (!reason) throw new Error('El motivo de rechazo es obligatorio.');
    const reviewer = cisamReviewer_(ui);
    if (!reviewer) return;
    cisamResolveRequestById_({ id: plan.requestId, expectedRow: context.row,
      expectedValues: values, decision: CISAM_CFG.VALUES.REJECTED,
      reviewer: reviewer, reason: reason });
    ui.alert('Solicitud ' + plan.requestId + ' rechazada. La iniciativa no se ha modificado.');
  } catch (error) {
    ui.alert('No se ha podido rechazar la solicitud', error.message, ui.ButtonSet.OK);
    throw error;
  }
}

/** Valida la fila leída. La autorización del actor corresponde a la futura capa de acceso. */

function cisamFindRequestRowById_(sheet, map, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) throw new Error('No se encuentra la solicitud ' + id + '.');
  const ids = sheet.getRange(2, map.column('ID de solicitud'), lastRow - 1, 1).getDisplayValues();
  const matches = [];
  ids.forEach(function (entry, index) {
    if (normalizeCisamHeader_(entry[0]).toUpperCase() === id) matches.push(index + 2);
  });
  if (matches.length !== 1) {
    throw new Error(matches.length ? 'El ID de solicitud ' + id + ' está duplicado.' : 'No se encuentra la solicitud ' + id + '.');
  }
  return matches[0];
}

/** Núcleo de escritura por ID para el menú y una futura API autorizada. */
function cisamResolveRequestById_(input) {
  const id = normalizeCisamHeader_(input.id).toUpperCase();
  if (!/^CAMBIO-\d+$/.test(id) || !Array.isArray(input.expectedValues)) {
    throw new Error('Faltan el ID o el estado previo de la solicitud.');
  }
  const operationId = cisamReviewOperationId_(input);
  const reviewer = cisamText_(input.reviewer).trim();
  const reason = cisamText_(input.reason).trim();
  if (!reviewer) throw new Error('Falta la identidad del revisor.');
  if (input.decision === CISAM_CFG.VALUES.REJECTED && !reason) {
    throw new Error('El motivo de rechazo es obligatorio.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let changedCount = 0;
  let selectorRelevant = false;
  try {
    const spreadsheet = cisamSpreadsheet_();
    cisamRequireMenuWriteMode_(spreadsheet);
    const requestSheet = spreadsheet.getSheetByName(CISAM_CFG.SHEETS.REQUESTS);
    if (!requestSheet) throw new Error('No existe la hoja ' + CISAM_CFG.SHEETS.REQUESTS + '.');
    const requestMap = cisamHeaderMap_(requestSheet, cisamRequestHeaders_());
    const requestRow = cisamFindRequestRowById_(requestSheet, requestMap, id);
    const latest = requestSheet.getRange(requestRow, 1, 1, requestSheet.getLastColumn()).getDisplayValues()[0];
    const stale = (input.expectedRow && requestRow !== input.expectedRow) ||
      latest.length !== input.expectedValues.length || latest.some(function (value, index) {
        return cisamText_(value) !== cisamText_(input.expectedValues[index]);
      });
    if (stale) throw new Error('La solicitud ha cambiado durante la revisión. Vuelva a seleccionarla y compruebe sus datos.');
    const review = cisamRequestReview_(latest, requestMap, input.decision);
    if (review.requestId !== id) throw new Error('La solicitud seleccionada no coincide con el ID solicitado.');
    const reviewedAt = cisamDateText_(new Date());
    const updates = [];
    let masterBefore = null;
    let master = null;
    let masterMap = null;
    let masterRow = null;
    let history = null;
    let historyMap = null;
    if (input.decision === CISAM_CFG.VALUES.APPROVED) {
      master = spreadsheet.getSheetByName(CISAM_CFG.SHEETS.MASTER);
      history = spreadsheet.getSheetByName(CISAM_CFG.SHEETS.HISTORY);
      if (!master || !history) throw new Error('Falta la hoja de iniciativas o de historial.');
      masterMap = cisamHeaderMap_(master, CISAM_CFG.MASTER_HEADERS);
      historyMap = cisamHeaderMap_(history, CISAM_CFG.HISTORY_HEADERS);
      masterRow = cisamFindMasterRowById_(master, masterMap, review.cisamId);
      const masterValues = master.getRange(masterRow, 1, 1, master.getLastColumn()).getDisplayValues()[0];
      masterBefore = masterValues.slice();
    }
    const decisionPlan = cisamRequestDecisionPlan_(latest, requestMap, masterBefore, masterMap,
      input.decision, reviewer, reason, reviewedAt, operationId);
    if (history) {
      const historyStartRow = cisamNextDataRow_(history, historyMap.column('ID de cambio'));
      const historyIds = cisamNextHistoryIds_(history, historyMap.column('ID de cambio'), decisionPlan.historyEntries.length);
      if (decisionPlan.historyEntries.length) cisamEnsureRows_(history, historyStartRow + decisionPlan.historyEntries.length - 1);
      decisionPlan.historyEntries.forEach(function (change, index) {
        updates.push(cisamUpdateRowRequest_(history.getSheetId(), historyStartRow + index, 1,
          [historyIds[index], id, decisionPlan.cisamId, reviewedAt, reviewer, change.field, change.oldValue, change.newValue]));
      });
    }
    decisionPlan.masterChanges.forEach(function (change) {
      updates.push(cisamUpdateCellRequest_(master.getSheetId(), masterRow, masterMap.column(change.header), change.value));
    });
    decisionPlan.requestChanges.forEach(function (change) {
      updates.push(cisamUpdateCellRequest_(requestSheet.getSheetId(), requestRow, requestMap.column(change.header), change.value));
    });
    changedCount = decisionPlan.historyEntries.length;
    selectorRelevant = decisionPlan.selectorRelevant;
    if (operationId) input.beforeCommit({ operationId: operationId, caseId: id,
      decision: input.decision, reviewer: reviewer, reason: reason,
      before: latest.slice(), masterBefore: masterBefore,
      reviewedAt: reviewedAt });
    cisamBatchUpdate_(spreadsheet.getId(), updates);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
  let selectorMessage = '';
  if (selectorRelevant) {
    try {
      actualizarSelectorIniciativas();
      selectorMessage = ' Selector actualizado.';
    } catch (selectorError) {
      selectorMessage = ' La aprobación es válida, pero el selector no pudo actualizarse; se reintentará con el activador diario. Error: ' + selectorError.message;
    }
  }
  return { id: id, decision: input.decision, changedCount: changedCount, selectorMessage: selectorMessage };
}

/** El registro y la autorización deben ejecutarse dentro de beforeCommit, bajo el mismo bloqueo. */


function cisamSelectedRequest_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const configuredId = PropertiesService.getScriptProperties().getProperty(CISAM_CFG.PROPERTIES.SPREADSHEET_ID);
  if (!spreadsheet || spreadsheet.getId() !== configuredId) {
    throw new Error('Ejecute esta acción desde el libro configurado para CISAM.');
  }
  const sheet = spreadsheet.getActiveSheet();
  if (!sheet || sheet.getName() !== CISAM_CFG.SHEETS.REQUESTS) {
    throw new Error('Seleccione una fila de la hoja ' + CISAM_CFG.SHEETS.REQUESTS + '.');
  }
  const row = sheet.getActiveRange().getRow();
  if (row < 2) throw new Error('Seleccione una fila de datos, no el encabezado.');
  return { sheet: sheet, row: row, map: cisamHeaderMap_(sheet, cisamRequestHeaders_()) };
}

function cisamReviewer_(ui) {
  const email = Session.getActiveUser().getEmail();
  if (email) return email;
  const answer = ui.prompt('Identificación del revisor', 'Google no facilita su correo. Escriba su nombre completo:', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return '';
  const name = answer.getResponseText().trim();
  if (!name) throw new Error('Debe identificarse el revisor.');
  return name;
}

function cisamNextHistoryIds_(history, idColumn, count) {
  if (!count) return [];
  let maximum = 0;
  if (history.getLastRow() > 1) {
    history.getRange(2, idColumn, history.getLastRow() - 1, 1).getDisplayValues().forEach(function (row) {
      const match = normalizeCisamHeader_(row[0]).match(/^HIST-(\d+)$/i);
      if (match) maximum = Math.max(maximum, Number(match[1]));
    });
  }
  return Array.from({ length: count }, function (_, index) {
    return 'HIST-' + String(maximum + index + 1).padStart(6, '0');
  });
}
