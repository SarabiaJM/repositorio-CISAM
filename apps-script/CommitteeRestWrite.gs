/** Convierte un plan de decisión en un único lote Sheets API, sin efectuar escrituras. */
function cisamCommitteeWritePlan_(record, snapshot, sheetIds, historyPosition) {
  if (!record || !snapshot || !sheetIds || !record.operationId ||
      !Number.isInteger(snapshot.rowNumber) || snapshot.rowNumber < 2) {
    throw new Error('Faltan datos verificados para construir la resolución.');
  }
  const updates = [];
  const cell = function (sheetName, row, map, change) {
    const sheetId = sheetIds[sheetName];
    if (!Number.isInteger(sheetId) || sheetId < 0) {
      throw new Error('Falta el identificador de la pestaña ' + sheetName + '.');
    }
    updates.push(cisamUpdateCellRequest_(sheetId, row, map.column(change.header), change.value));
  };
  if (/^CISAM-\d+$/.test(record.caseId)) {
    if (record.decision !== CISAM_CFG.VALUES.APPROVED &&
        record.decision !== CISAM_CFG.VALUES.ARCHIVED) {
      throw new Error('Decisión de iniciativa no permitida.');
    }
    const map = cisamDecisionHeaderMap_(snapshot.headers, CISAM_CFG.MASTER_HEADERS);
    if (normalizeCisamHeader_(snapshot.row[map.column('ID') - 1]).toUpperCase() !== record.caseId) {
      throw new Error('La fila de iniciativa no coincide con el expediente.');
    }
    const publish = record.decision === CISAM_CFG.VALUES.APPROVED ?
      CISAM_CFG.VALUES.YES : CISAM_CFG.VALUES.NO;
    cisamInitiativeDecisionChanges_(snapshot.row, map, record.decision, publish,
      record.actor, record.reason, record.createdAt, record.operationId)
      .forEach(function (change) { cell(CISAM_CFG.SHEETS.MASTER, snapshot.rowNumber, map, change); });
    return { requests: updates, changedCount: 0, selectorRelevant: true };
  }
  if (!/^CAMBIO-\d+$/.test(record.caseId) ||
      (record.decision !== CISAM_CFG.VALUES.APPROVED &&
        record.decision !== CISAM_CFG.VALUES.REJECTED)) {
    throw new Error('Expediente o decisión de solicitud no permitidos.');
  }
  const requestMap = cisamDecisionHeaderMap_(snapshot.headers, cisamRequestHeaders_());
  if (normalizeCisamHeader_(snapshot.row[requestMap.column('ID de solicitud') - 1]).toUpperCase() !== record.caseId) {
    throw new Error('La fila de solicitud no coincide con el expediente.');
  }
  const approving = record.decision === CISAM_CFG.VALUES.APPROVED;
  const masterMap = approving ?
    cisamDecisionHeaderMap_(snapshot.masterHeaders, CISAM_CFG.MASTER_HEADERS) : null;
  if (approving && (!Number.isInteger(snapshot.masterRowNumber) || snapshot.masterRowNumber < 2)) {
    throw new Error('Falta la fila de la iniciativa afectada.');
  }
  const plan = cisamRequestDecisionPlan_(snapshot.row, requestMap,
    approving ? snapshot.masterRow : null, masterMap,
    record.decision, record.actor, record.reason, record.createdAt, record.operationId);
  plan.masterChanges.forEach(function (change) {
    cell(CISAM_CFG.SHEETS.MASTER, snapshot.masterRowNumber, masterMap, change);
  });
  if (plan.historyEntries.length) {
    if (!historyPosition || !Number.isInteger(historyPosition.startRow) ||
        historyPosition.startRow < 2 || !Array.isArray(historyPosition.ids) ||
        historyPosition.ids.length !== plan.historyEntries.length) {
      throw new Error('Faltan las posiciones e ID del historial.');
    }
    const historySheetId = sheetIds[CISAM_CFG.SHEETS.HISTORY];
    if (!Number.isInteger(historySheetId) || historySheetId < 0) {
      throw new Error('Falta el identificador de la pestaña de historial.');
    }
    plan.historyEntries.forEach(function (change, index) {
      updates.push(cisamUpdateRowRequest_(historySheetId, historyPosition.startRow + index, 1,
        [historyPosition.ids[index], record.caseId, plan.cisamId, record.createdAt,
          record.actor, change.field, change.oldValue, change.newValue]));
    });
  }
  plan.requestChanges.forEach(function (change) {
    cell(CISAM_CFG.SHEETS.REQUESTS, snapshot.rowNumber, requestMap, change);
  });
  return { requests: updates, changedCount: plan.historyEntries.length,
    selectorRelevant: plan.selectorRelevant };
}
