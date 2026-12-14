/** Reglas puras de decisión compartidas por el menú y el futuro backend REST. */
const CISAM_WRITER_CONTROL_SHEET = 'CONTROL_COMITE';
const CISAM_WRITER_CONTROL_REQUIRED_PROPERTY = 'CISAM_CONTROL_REQUIRED';

function cisamWriterModeFromRows_(rows) {
  if (!Array.isArray(rows) || rows.length < 2 ||
      !Array.isArray(rows[0]) || rows[0][0] !== 'Clave' || rows[0][1] !== 'Valor' ||
      !Array.isArray(rows[1]) || rows[1][0] !== 'ESCRITURA' ||
      ['MENU', 'INTERFAZ', 'TRANSICION'].indexOf(rows[1][1]) === -1) {
    throw new Error('El control de modo del comité falta o no es válido.');
  }
  return rows[1][1];
}

/** El libro anterior al control conserva el menú como única vía de escritura. */
function cisamRequireMenuWriteMode_(spreadsheet) {
  const control = spreadsheet.getSheetByName(CISAM_WRITER_CONTROL_SHEET);
  if (!control) {
    if (PropertiesService.getScriptProperties().getProperty(CISAM_WRITER_CONTROL_REQUIRED_PROPERTY) === 'true') {
      throw new Error('Falta el control de modo obligatorio del comité.');
    }
    return;
  }
  const mode = cisamWriterModeFromRows_(control.getRange(1, 1, 2, 2).getDisplayValues());
  if (mode !== 'MENU') throw new Error('El menú de respaldo no está activo. Modo actual: ' + mode + '.');
}

function cisamDecisionHeaderMap_(headers, requiredHeaders) {
  const columns = {};
  const duplicates = [];
  headers.forEach(function (header, index) {
    const key = normalizeCisamHeader_(header);
    if (!key) return;
    if (columns[key]) duplicates.push(key);
    columns[key] = index + 1;
  });
  const missing = requiredHeaders.filter(function (header) {
    return !columns[normalizeCisamHeader_(header)];
  });
  if (duplicates.length || missing.length) {
    throw new Error('Encabezados no válidos. Faltan: ' + (missing.join(', ') || 'ninguno') +
      '. Duplicados: ' + (duplicates.join(', ') || 'ninguno') + '.');
  }
  return { headers: headers, column: function (header) {
    return columns[normalizeCisamHeader_(header)];
  } };
}

function cisamInitiativeTransition_(values, map, newStatus, publishValue) {
  const validDecision = newStatus === CISAM_CFG.VALUES.APPROVED &&
      publishValue === CISAM_CFG.VALUES.YES ||
    newStatus === CISAM_CFG.VALUES.ARCHIVED && publishValue === CISAM_CFG.VALUES.NO;
  if (!validDecision) throw new Error('Decisión de iniciativa no permitida.');
  const id = normalizeCisamHeader_(values[map.column('ID') - 1]).toUpperCase();
  if (!/^CISAM-\d+$/.test(id)) throw new Error('ID CISAM no válido.');
  const status = values[map.column('Estado') - 1];
  const currentPublish = values[map.column('Publicar') - 1];
  const isPending = status === CISAM_CFG.VALUES.PENDING && currentPublish === CISAM_CFG.VALUES.NO;
  const isPublished = status === CISAM_CFG.VALUES.APPROVED && currentPublish === CISAM_CFG.VALUES.YES;
  const isArchived = status === CISAM_CFG.VALUES.ARCHIVED && currentPublish === CISAM_CFG.VALUES.NO;
  if (newStatus === CISAM_CFG.VALUES.APPROVED ? !(isPending || isArchived) : !(isPending || isPublished)) {
    throw new Error('Para aprobar, la iniciativa debe estar Pendiente/No o Archivada/No. Para archivar, debe estar Pendiente/No o Aprobada/Sí. Estado actual: ' + status + '; Publicar: ' + currentPublish + '.');
  }
  const name = cisamText_(values[map.column('Nombre de la Actividad / Acción / Iniciativa') - 1]).trim();
  const university = cisamText_(values[map.column('Universidad') - 1]).trim();
  if (!name || !university) throw new Error('La iniciativa debe tener Universidad y Nombre antes de resolverse.');
  return { id: id, status: status, currentPublish: currentPublish,
    isPublished: isPublished, name: name, university: university };
}

function cisamInitiativeDecisionChanges_(values, map, newStatus, publishValue,
    reviewer, notes, reviewedAt, operationId) {
  cisamInitiativeTransition_(values, map, newStatus, publishValue);
  if (!cisamText_(reviewer).trim()) throw new Error('Falta la identidad del revisor.');
  if (!cisamText_(reviewedAt).trim()) throw new Error('Falta la fecha de revisión.');
  notes = cisamText_(notes).trim();
  if (newStatus === CISAM_CFG.VALUES.ARCHIVED && !notes) throw new Error('El motivo del archivo es obligatorio.');
  const previousNotes = cisamText_(values[map.column('Observaciones_revisión') - 1]).trim();
  const newEntry = reviewedAt + ' — ' + reviewer + ': ' +
    (newStatus === CISAM_CFG.VALUES.ARCHIVED ? 'Archivo' : 'Aprobación') +
    (notes ? ' — ' + notes : '') + (operationId ? ' ' + cisamReviewOperationMarker_(operationId) : '');
  return [
    { header: 'Estado', value: newStatus },
    { header: 'Publicar', value: publishValue },
    { header: 'Fecha_última_revisión', value: reviewedAt },
    { header: 'Responsable_revisión', value: reviewer },
    { header: 'Observaciones_revisión', value: [previousNotes, newEntry].filter(Boolean).join('\n') }
  ];
}

function cisamRequestReview_(values, map, decision) {
  if (decision !== CISAM_CFG.VALUES.APPROVED && decision !== CISAM_CFG.VALUES.REJECTED) {
    throw new Error('Decisión de solicitud no permitida.');
  }
  const status = values[map.column('Estado de la solicitud') - 1];
  if (status !== CISAM_CFG.VALUES.PENDING) {
    throw new Error('Solo puede ' + (decision === CISAM_CFG.VALUES.APPROVED ? 'aprobarse' : 'rechazarse') +
      ' una solicitud con estado Pendiente. Estado actual: ' + status + '.');
  }
  const requestId = normalizeCisamHeader_(values[map.column('ID de solicitud') - 1]).toUpperCase();
  if (!/^CAMBIO-\d+$/.test(requestId)) throw new Error('ID de solicitud no válido.');
  const cisamId = normalizeCisamHeader_(values[map.column('ID CISAM afectado') - 1]).toUpperCase();
  const rawType = cisamText_(values[map.column('Tipo de solicitud') - 1]).trim();
  const requestType = rawType || CISAM_CFG.VALUES.REQUEST_CHANGE;
  if ([CISAM_CFG.VALUES.REQUEST_CHANGE, CISAM_CFG.VALUES.REQUEST_ARCHIVE].indexOf(requestType) === -1) {
    throw new Error('Tipo de solicitud no reconocido.');
  }
  if (decision === CISAM_CFG.VALUES.REJECTED) {
    return { requestId: requestId, cisamId: cisamId, requestType: requestType,
      selectedFields: [], proposals: {} };
  }
  if (!/^CISAM-\d+$/.test(cisamId)) throw new Error('ID CISAM afectado no válido.');
  if (requestType === CISAM_CFG.VALUES.REQUEST_ARCHIVE) {
    if (!cisamText_(values[map.column('Justificación') - 1]).trim()) {
      throw new Error('La solicitud de archivo no incluye un motivo.');
    }
    if (cisamText_(values[map.column('Campos que desea modificar') - 1]).trim()) {
      throw new Error('Una solicitud de archivo no puede proponer cambios de campos.');
    }
    return { requestId: requestId, cisamId: cisamId, requestType: requestType,
      selectedFields: [], proposals: {} };
  }
  const selectedFields = uniqueCisam_(splitCisamMulti_(values[map.column('Campos que desea modificar') - 1]));
  const editableHeaders = CISAM_FIELD_DEFS.map(function (field) { return field.header; });
  const invalidFields = selectedFields.filter(function (field) { return editableHeaders.indexOf(field) === -1; });
  if (!selectedFields.length || invalidFields.length) {
    throw new Error('La lista de campos a modificar está vacía o contiene campos no permitidos: ' + invalidFields.join(', ') + '.');
  }
  const proposals = {};
  const missing = [];
  selectedFields.forEach(function (field) {
    const value = cisamText_(values[map.column('Propuesta — ' + field) - 1]);
    proposals[field] = value;
    cisamValidateDeleteProposal_(value);
    if (!value.trim()) missing.push(field);
  });
  if (missing.length) {
    throw new Error('No se puede aprobar: faltan propuestas para ' + missing.join(', ') + '. Use [ELIMINAR] para solicitar un valor vacío.');
  }
  return { requestId: requestId, cisamId: cisamId, requestType: requestType,
    selectedFields: selectedFields, proposals: proposals };
}

function cisamRequestDecisionPlan_(requestValues, requestMap, masterValues, masterMap,
    decision, reviewer, reason, reviewedAt, operationId) {
  const review = cisamRequestReview_(requestValues, requestMap, decision);
  reviewer = cisamText_(reviewer).trim();
  reason = cisamText_(reason).trim();
  if (!reviewer) throw new Error('Falta la identidad del revisor.');
  if (!cisamText_(reviewedAt).trim()) throw new Error('Falta la fecha de revisión.');
  if (decision === CISAM_CFG.VALUES.REJECTED && !reason) {
    throw new Error('El motivo de rechazo es obligatorio.');
  }
  const masterChanges = [];
  const historyEntries = [];
  if (decision === CISAM_CFG.VALUES.APPROVED) {
    if (!Array.isArray(masterValues) || !masterMap ||
        normalizeCisamHeader_(masterValues[masterMap.column('ID') - 1]).toUpperCase() !== review.cisamId) {
      throw new Error('No coincide la iniciativa afectada por la solicitud.');
    }
    if (review.requestType === CISAM_CFG.VALUES.REQUEST_ARCHIVE) {
      const status = masterValues[masterMap.column('Estado') - 1];
      const publish = masterValues[masterMap.column('Publicar') - 1];
      if (status !== CISAM_CFG.VALUES.APPROVED || publish !== CISAM_CFG.VALUES.YES) {
        throw new Error('La iniciativa ya no está aprobada y publicada; revise la solicitud de archivo.');
      }
      const requestReason = cisamText_(requestValues[requestMap.column('Justificación') - 1]).trim();
      const archiveNotes = 'Solicitud ' + review.requestId + ': ' + requestReason +
        (reason ? ' · Comité: ' + reason : '');
      cisamInitiativeDecisionChanges_(masterValues, masterMap, CISAM_CFG.VALUES.ARCHIVED,
        CISAM_CFG.VALUES.NO, reviewer, archiveNotes, reviewedAt, operationId)
        .forEach(function (change) { masterChanges.push(change); });
    } else review.selectedFields.forEach(function (field) {
      const oldValue = cisamText_(masterValues[masterMap.column(field) - 1]);
      const rawProposal = review.proposals[field].trim();
      const newValue = rawProposal.toUpperCase() === CISAM_CFG.VALUES.DELETE_TOKEN ? '' : review.proposals[field];
      if (oldValue !== newValue) {
        masterChanges.push({ header: field, value: newValue });
        historyEntries.push({ field: field, oldValue: oldValue, newValue: newValue });
      }
    });
    if (review.requestType !== CISAM_CFG.VALUES.REQUEST_ARCHIVE) {
      masterChanges.push({ header: 'Fecha_última_revisión', value: reviewedAt });
    }
  }
  const requestChanges = [];
  if (decision === CISAM_CFG.VALUES.APPROVED) requestChanges.push({ header: 'Validación', value: 'Correcta' });
  requestChanges.push({ header: 'Estado de la solicitud', value: decision });
  requestChanges.push({ header: 'Fecha de revisión', value: reviewedAt });
  requestChanges.push({ header: 'Revisor', value: reviewer });
  requestChanges.push({ header: 'Motivo o comentarios de resolución',
    value: operationId ? [reason, cisamReviewOperationMarker_(operationId)].filter(Boolean).join(' ') : reason });
  return { requestId: review.requestId, cisamId: review.cisamId,
    requestChanges: requestChanges, masterChanges: masterChanges,
    historyEntries: historyEntries,
    selectorRelevant: decision === CISAM_CFG.VALUES.APPROVED &&
      review.requestType === CISAM_CFG.VALUES.REQUEST_ARCHIVE || historyEntries.some(function (change) {
      return change.field === 'Nombre de la Actividad / Acción / Iniciativa' || change.field === 'Universidad';
    }) };
}

function cisamReviewOperationId_(input) {
  if (input.operationId == null && input.beforeCommit == null) return '';
  if (typeof input.operationId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId) ||
      typeof input.beforeCommit !== 'function') {
    throw new Error('La operación requiere un identificador UUID y un registro previo.');
  }
  return input.operationId.toLowerCase();
}

function cisamReviewOperationMarker_(operationId) {
  return '[op:' + operationId + ']';
}
