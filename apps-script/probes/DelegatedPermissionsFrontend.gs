/**
 * Fase 0: interfaz para probar permisos y expedientes ficticios.
 * Sustituye al frontend de diagnóstico cuando se autorice su despliegue.
 * Se ejecuta como el visitante. No solicita permisos de Drive ni Sheets.
 * Propiedades: PHASE0_BACKEND_URL y PHASE0_BRIDGE_SECRET.
 */
function doGet() {
  return HtmlService.createHtmlOutput(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CISAM · Comité de revisión</title>
<style>
:root{font:16px system-ui,sans-serif;color:#172b3b;background:#f5f7fa}*{box-sizing:border-box}
body{max-width:1100px;margin:0 auto;padding:1.5rem;line-height:1.45}h1{margin:.2rem 0}h2{margin:0 0 .8rem}
.muted{color:#536675}.shell{background:#fff;border:1px solid #dce3e9;border-radius:12px;padding:1.25rem;margin:1rem 0;box-shadow:0 2px 10px #1630420c}
.badge{display:inline-block;background:#e4edf5;border-radius:20px;padding:.2rem .65rem;font-size:.85rem;font-weight:600}
.toolbar{display:grid;grid-template-columns:1fr 1fr 1.2fr 2fr auto;gap:.75rem;align-items:end}.casePicker{display:grid;grid-template-columns:1fr auto;gap:.75rem;align-items:end;margin-top:1rem}
label{display:block;font-weight:600;font-size:.9rem}input,select,textarea{display:block;width:100%;margin-top:.25rem;padding:.65rem;border:1px solid #b8c6d0;border-radius:6px;font:inherit;background:#fff;color:inherit}
textarea{min-height:5rem;resize:vertical}button{padding:.68rem 1rem;margin:.3rem .4rem .3rem 0;border:0;border-radius:6px;background:#145d84;color:#fff;font:inherit;cursor:pointer}button.secondary{background:#e7edf2;color:#193d54}button:disabled{opacity:.5;cursor:not-allowed}
.details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.65rem 1rem}.field{padding:.5rem 0;border-bottom:1px solid #e7edf2;overflow-wrap:anywhere}.field dt{font-size:.82rem;font-weight:600;color:#526473}.field dd{margin:.25rem 0 0;white-space:pre-wrap}
.decision{border-top:1px solid #dce3e9;margin-top:1.25rem;padding-top:1rem}.decisionGrid{display:grid;grid-template-columns:1fr 2fr;gap:1rem;align-items:start}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.65rem;border-bottom:1px solid #dce3e9;vertical-align:top;overflow-wrap:anywhere}th{background:#f2f6f8}.removed{color:#9b2b20;font-weight:700}
#committeeMessage{padding:.8rem;border-radius:6px;background:#edf4f8;margin:.8rem 0;white-space:pre-wrap}#committeeMessage.error{background:#fff0ed;color:#9b2b20}
#result{white-space:pre-wrap;background:#f4f5f7;padding:1rem;border-radius:.4rem;overflow:auto}.technical{margin-top:1.5rem}.technical summary{cursor:pointer;font-weight:600}
@media(max-width:750px){.toolbar,.casePicker,.decisionGrid,.details{grid-template-columns:1fr}body{padding:.75rem}}
</style></head>
<body><header><span class="badge">Entorno de prueba · datos ficticios</span><h1>CISAM · Comité de revisión</h1>
<p class="muted">Consulta y resolución de expedientes de la copia aislada.</p><p id="identity">Comprobando identidad…</p></header>
<section id="committeeActions" class="shell" hidden><h2>Expedientes</h2>
<div class="toolbar"><label>Tipo<select id="committeeType"><option value="">Todos</option><option>Iniciativa</option><option>Solicitud de cambio</option><option>Solicitud de archivo</option></select></label>
<label>Estado<select id="committeeStatus"><option value="">Todos</option><option value="Pendiente">Pendiente</option><option value="Aprobada">Aprobada</option><option value="Archivada">Archivada</option><option value="Rechazada">Rechazada</option></select></label>
<label>Universidad<select id="committeeUniversity"><option value="">Todas</option></select></label>
<label>Buscar<input id="committeeSearch" type="search" placeholder="ID, iniciativa o universidad"></label>
<button id="refreshCommittee" type="button" class="secondary">Actualizar lista</button></div>
<div class="casePicker"><label>Elegir expediente<select id="committeeCaseId"><option value="">Cargando expedientes…</option></select></label>
<button id="readCommitteeCase" type="button" class="secondary">Abrir ficha</button></div>
<p id="committeeListMeta" class="muted"></p><p id="committeeMessage" role="status" aria-live="polite">Cargando expedientes…</p>
<article id="committeeCard" hidden><h2 id="committeeCardTitle"></h2><p id="committeeCardMeta" class="muted"></p>
<div id="committeeFields" class="details"></div><div id="committeeComparison" hidden><h3>Cambios solicitados</h3><table><thead><tr><th>Campo</th><th>Valor actual</th><th>Propuesta</th></tr></thead><tbody id="committeeComparisonRows"></tbody></table></div>
<div class="decision"><h3>Registrar decisión</h3><p id="committeeDecisionHint" class="muted"></p>
<div class="decisionGrid"><label>Decisión<select id="committeeDecision"></select></label>
<label>Motivo u observaciones<textarea id="committeeReason" maxlength="2000" placeholder="Escriba aquí el motivo cuando sea obligatorio"></textarea></label></div>
<button id="resolveCommitteeCase" type="button">Resolver expediente</button></div></article>
<div class="decision"><h3>Consultar una operación</h3><label>Identificador de operación<input id="committeeOperationId" type="text" autocomplete="off" placeholder="Se mostrará al registrar la decisión"></label>
<button id="checkCommitteeOperation" type="button" class="secondary">Consultar resultado sin repetir</button></div></section>
<details class="technical"><summary>Herramientas técnicas de la prueba</summary>
<p>Estas herramientas actúan únicamente sobre archivos ficticios. La lectura del archivo de permisos solo se puede cambiar para <strong>nsempere@umh.es</strong>.</p>
<div id="caseActions" hidden><h2>Expedientes ficticios</h2>
<button id="listCases" type="button">Consultar expedientes</button>
<button id="listCisamFixture" type="button">Consultar libro con esquema CISAM</button>
<button id="resolveCase" type="button">Aprobar F0-002</button>
<label for="operationId">Identificador de operación</label>
<input id="operationId" type="text" size="38" autocomplete="off" placeholder="Se mostrará tras la aprobación">
<button id="checkOperation" type="button">Consultar resultado</button></div>
<div id="cisamFixtureActions" hidden><h2>Libro ficticio con esquema CISAM</h2>
<button id="approveFixtureRequest" type="button">Aprobar SOL-900001</button>
<button id="archiveFixtureInitiative" type="button">Archivar CISAM-900002</button>
<button id="approveFixtureInitiative" type="button">Aprobar CISAM-900001</button><br>
<label for="cisamOperationId">Identificador de operación</label>
<input id="cisamOperationId" type="text" size="38" autocomplete="off">
<button id="checkCisamOperation" type="button">Consultar resultado del libro</button></div>
<div id="actions" hidden><label for="member">Cuenta para consultar o cambiar roles</label>
<select id="member"><option value="nsempere@umh.es">nsempere@umh.es</option><option value="j.sarabia.marin@gmail.com">j.sarabia.marin@gmail.com</option><option value="jsarabia@umh.es">jsarabia@umh.es</option></select><br>
<button id="refresh" type="button">Consultar acceso y roles</button>
<button id="grant" type="button">Conceder lectura</button>
<button id="revoke" type="button">Retirar lectura</button>
<button id="grantResolve" type="button">Activar resolución</button>
<button id="revokeResolve" type="button">Desactivar resolución</button>
<button id="grantAdmin" type="button">Activar administración</button>
<button id="revokeAdmin" type="button">Desactivar administración</button></div>
<pre id="result" role="status" aria-live="polite">Esperando respuesta…</pre></details>
<script>
const identity = document.getElementById('identity');
const result = document.getElementById('result');
const actions = document.getElementById('actions');
const caseActions = document.getElementById('caseActions');
const cisamFixtureActions = document.getElementById('cisamFixtureActions');
const committeeActions = document.getElementById('committeeActions');
let committeeCase = null;
let committeeCases = [];
let committeeBusy = false;
let committeeCanResolve = false;
let committeeSlowReadTimer = null;
const committeeMessage = document.getElementById('committeeMessage');
const committeeSelect = document.getElementById('committeeCaseId');
const committeeDecision = document.getElementById('committeeDecision');
const committeeVisibleLimit = 50;
function busy(value) {
  committeeBusy = value;
  if (!value && committeeSlowReadTimer) {
    clearTimeout(committeeSlowReadTimer);
    committeeSlowReadTimer = null;
  }
  for (const button of document.querySelectorAll('button')) button.disabled = value;
  if (!value) document.getElementById('resolveCommitteeCase').disabled =
    !committeeCanResolve || !committeeCase || !committeeDecision.options.length;
}
function warnIfCommitteeReadIsSlow() {
  if (committeeSlowReadTimer) clearTimeout(committeeSlowReadTimer);
  committeeSlowReadTimer = setTimeout(() => {
    if (committeeBusy) setCommitteeMessage(
      'La consulta sigue en curso. Algunas respuestas tardan más de un minuto; espere antes de repetirla.');
  }, 15000);
}
function show(data) { result.textContent = JSON.stringify(data, null, 2); busy(false); }
function fail(error) { result.textContent = error && error.message || String(error); busy(false); }
function setCommitteeMessage(message, error) {
  committeeMessage.textContent = message;
  committeeMessage.className = error ? 'error' : '';
}
function committeeValue(data, header, master) {
  const headers = master ? data.masterHeaders : data.headers;
  const row = master ? data.masterRow : data.row;
  const index = headers ? headers.indexOf(header) : -1;
  return index < 0 ? '' : String(row[index] || '');
}
function appendCommitteeField(container, label, value) {
  const box = document.createElement('div'); box.className = 'field';
  const title = document.createElement('dt'); title.textContent = label;
  const content = document.createElement('dd'); content.textContent = value || '—';
  box.append(title, content); container.append(box);
}
function committeeDecisions(data) {
  if (data.caseId.startsWith('CISAM-')) {
    const status = committeeValue(data, 'Estado');
    const publish = committeeValue(data, 'Publicar');
    const options = [];
    if ((status === 'Pendiente' || status === 'Archivada') && publish === 'No')
      options.push(['Aprobada', 'Aprobar y publicar']);
    if (status === 'Pendiente' && publish === 'No' || status === 'Aprobada' && publish === 'Sí')
      options.push(['Archivada', 'Archivar y retirar de publicación']);
    return options;
  }
  if (committeeValue(data, 'Estado de la solicitud') !== 'Pendiente') return [];
  if (committeeValue(data, 'Tipo de solicitud') === 'Solicitar el archivo de una iniciativa') {
    const canArchive = committeeValue(data, 'Estado', true) === 'Aprobada' &&
      committeeValue(data, 'Publicar', true) === 'Sí';
    return (canArchive ? [['Aprobada', 'Aprobar archivo']] : [])
      .concat([['Rechazada', 'Rechazar archivo']]);
  }
  return [['Aprobada', 'Aprobar solicitud'], ['Rechazada', 'Rechazar solicitud']];
}
function renderCommitteeCase(data) {
  const initiative = data.caseId.startsWith('CISAM-');
  const archiveRequest = !initiative &&
    committeeValue(data, 'Tipo de solicitud') === 'Solicitar el archivo de una iniciativa';
  const fields = document.getElementById('committeeFields');
  const comparison = document.getElementById('committeeComparison');
  const comparisons = document.getElementById('committeeComparisonRows');
  fields.replaceChildren(); comparisons.replaceChildren();
  document.getElementById('committeeCard').hidden = false;
  document.getElementById('committeeCardTitle').textContent = initiative ?
    committeeValue(data, 'Nombre de la Actividad / Acción / Iniciativa') :
    committeeValue(data, 'Identificación completa de la iniciativa seleccionada') || data.caseId;
  document.getElementById('committeeCardMeta').textContent = data.caseId + ' · ' +
    (initiative ? 'Iniciativa · ' + committeeValue(data, 'Estado') + ' · Publicar: ' +
      committeeValue(data, 'Publicar') :
      (archiveRequest ? 'Solicitud de archivo' : 'Solicitud de cambio') + ' · ' +
      committeeValue(data, 'Estado de la solicitud') + ' · Iniciativa: ' +
      committeeValue(data, 'ID CISAM afectado'));
  if (archiveRequest) {
    appendCommitteeField(fields, 'Iniciativa', committeeValue(data,
      'Nombre de la Actividad / Acción / Iniciativa', true));
    appendCommitteeField(fields, 'Universidad', committeeValue(data, 'Universidad', true));
    appendCommitteeField(fields, 'Estado actual', committeeValue(data, 'Estado', true) +
      ' · Publicar: ' + committeeValue(data, 'Publicar', true));
    appendCommitteeField(fields, 'Motivo solicitado', committeeValue(data, 'Justificación'));
    appendCommitteeField(fields, 'Solicitante', committeeValue(data, 'Correo de la persona solicitante'));
    appendCommitteeField(fields, 'Fecha de solicitud', committeeValue(data, 'Fecha de solicitud'));
  } else data.headers.forEach((header, index) => {
    if (header === 'ID' || header === 'ID de solicitud' || header.startsWith('Propuesta — ')) return;
    appendCommitteeField(fields, header, String(data.row[index] || ''));
  });
  comparison.hidden = initiative || archiveRequest;
  if (!initiative && !archiveRequest) {
    const selected = committeeValue(data, 'Campos que desea modificar').split(/\\s*\\|\\s*/).filter(Boolean);
    selected.forEach(field => {
      const current = committeeValue(data, field, true);
      const proposal = committeeValue(data, 'Propuesta — ' + field);
      const tr = document.createElement('tr');
      [field, current || '—', proposal.trim().toUpperCase() === '[ELIMINAR]' ?
        'Se eliminará el contenido' : proposal || '—'].forEach((value, index) => {
        const td = document.createElement('td'); td.textContent = value;
        if (index === 2 && proposal.trim().toUpperCase() === '[ELIMINAR]') td.className = 'removed';
        tr.append(td);
      });
      comparisons.append(tr);
    });
    if (!selected.length) {
      const tr = document.createElement('tr'); const td = document.createElement('td');
      td.colSpan = 3; td.textContent = 'No hay campos seleccionados.';
      tr.append(td); comparisons.append(tr);
    }
  }
  committeeDecision.replaceChildren();
  committeeDecisions(data).forEach(([value, label]) => {
    const option = document.createElement('option'); option.value = value; option.textContent = label;
    committeeDecision.append(option);
  });
  document.getElementById('committeeReason').value = '';
  const archiveUnavailable = archiveRequest && committeeValue(data, 'Estado de la solicitud') === 'Pendiente' &&
    (committeeValue(data, 'Estado', true) !== 'Aprobada' ||
      committeeValue(data, 'Publicar', true) !== 'Sí');
  document.getElementById('committeeDecisionHint').textContent = !committeeCanResolve ?
    'Su cuenta puede consultar, pero no resolver expedientes.' : archiveUnavailable ?
    'La iniciativa ya no está aprobada y publicada. Puede rechazar la solicitud; no se puede aprobar su archivo.' :
    committeeDecision.options.length ? 'La ficha se comprobará de nuevo al confirmar.' :
      'Este expediente no tiene decisiones pendientes.';
  busy(false);
}
function renderCommitteeList() {
  const type = document.getElementById('committeeType').value;
  const status = document.getElementById('committeeStatus').value;
  const university = document.getElementById('committeeUniversity').value;
  const search = document.getElementById('committeeSearch').value.trim().toLocaleLowerCase('es');
  const previous = committeeSelect.value;
  const visible = committeeCases.filter(item => (!type || item.type === type) &&
    (!status || item.status === status) && (!university || item.university === university) &&
    (!search || [item.id, item.title, item.university, item.initiativeId]
      .some(value => String(value || '').toLocaleLowerCase('es').includes(search))))
    .sort((a, b) => Number(b.status === 'Pendiente') - Number(a.status === 'Pendiente') ||
      Number(b.id.split('-').pop()) - Number(a.id.split('-').pop()));
  const shown = visible.slice(0, committeeVisibleLimit);
  committeeSelect.replaceChildren();
  const placeholder = document.createElement('option'); placeholder.value = '';
  placeholder.textContent = visible.length ? 'Seleccione un expediente' : 'No hay expedientes con estos filtros';
  committeeSelect.append(placeholder);
  shown.forEach(item => {
    const option = document.createElement('option'); option.value = item.id;
    option.textContent = item.id + ' · ' + item.title + ' · ' + item.status;
    committeeSelect.append(option);
  });
  committeeSelect.value = shown.some(item => item.id === previous) ? previous : '';
  document.getElementById('committeeListMeta').textContent = 'Se muestran ' + shown.length +
    ' de ' + visible.length + ' expedientes que cumplen los filtros (' + committeeCases.length +
    ' en total). Los pendientes aparecen primero. Si falta uno, búsquelo por ID, nombre o universidad.';
  if (!committeeSelect.value || !committeeCase || committeeCase.caseId !== committeeSelect.value) {
    committeeCase = null; document.getElementById('committeeCard').hidden = true;
    document.getElementById('resolveCommitteeCase').disabled = true;
  }
}
function loadCommitteeList(preserveMessage) {
  const previousMessage = committeeMessage.textContent;
  committeeCase = null; document.getElementById('committeeCard').hidden = true;
  busy(true);
  if (!preserveMessage) setCommitteeMessage('Actualizando expedientes…');
  warnIfCommitteeReadIsSlow();
  google.script.run.withSuccessHandler(data => {
    show(data);
    if (!data.ok) { setCommitteeMessage(data.error || 'No se pudo consultar la lista.', true); return; }
    committeeCases = data.cases || [];
    const universitySelect = document.getElementById('committeeUniversity');
    const previousUniversity = universitySelect.value;
    universitySelect.replaceChildren();
    const all = document.createElement('option'); all.value = ''; all.textContent = 'Todas';
    universitySelect.append(all);
    [...new Set(committeeCases.map(item => item.university).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'es')).forEach(value => {
      const option = document.createElement('option'); option.value = value; option.textContent = value;
      universitySelect.append(option);
    });
    universitySelect.value = [...universitySelect.options].some(option => option.value === previousUniversity) ?
      previousUniversity : '';
    renderCommitteeList();
    setCommitteeMessage(preserveMessage ? previousMessage : 'Elija un expediente para consultar su ficha.');
  }).withFailureHandler(error => {
    fail(error); setCommitteeMessage(error && error.message || 'No se pudo consultar la lista.', true);
  }).phase0CommitteeList();
}
function loadCommitteeCase() {
  const caseId = committeeSelect.value;
  committeeCase = null; document.getElementById('committeeCard').hidden = true;
  if (!caseId) { setCommitteeMessage('Seleccione primero un expediente.'); busy(false); return; }
  busy(true); setCommitteeMessage('Consultando ficha…');
  warnIfCommitteeReadIsSlow();
  google.script.run.withSuccessHandler(data => {
    show(data);
    if (!data.ok) { setCommitteeMessage(data.error || 'No se pudo consultar la ficha.', true); return; }
    if (committeeSelect.value !== data.caseId) return;
    committeeCase = data; renderCommitteeCase(data);
    setCommitteeMessage('Ficha actualizada. Revise los datos antes de decidir.');
  }).withFailureHandler(error => {
    fail(error); setCommitteeMessage(error && error.message || 'No se pudo consultar la ficha.', true);
  }).phase0CommitteeCase(caseId);
}
function run(name) { busy(true); result.textContent = 'Comprobando…';
  google.script.run.withSuccessHandler(show).withFailureHandler(fail)[name](); }
document.getElementById('listCases').onclick = () => run('phase0ListCases');
document.getElementById('listCisamFixture').onclick = () => run('phase0ListCisamFixture');
document.getElementById('resolveCase').onclick = () => {
  if (confirm('¿Aprobar el expediente inventado F0-002? Esta acción escribe únicamente en la hoja de prueba.')) {
    const operationId = crypto.randomUUID();
    document.getElementById('operationId').value = operationId;
    busy(true); result.textContent = 'Comprobando…';
    google.script.run.withSuccessHandler(data => {
      show(data);
    }).withFailureHandler(fail).phase0ApproveCase(operationId);
  }
};
document.getElementById('checkOperation').onclick = () => {
  const operationId = document.getElementById('operationId').value.trim();
  if (!operationId) { result.textContent = 'Indique el identificador de operación.'; return; }
  busy(true); result.textContent = 'Consultando resultado sin volver a escribir…';
  google.script.run.withSuccessHandler(show).withFailureHandler(fail).phase0OperationStatus(operationId);
};
for (const [button, decision, caseId, reason] of [
  ['approveFixtureRequest', 'APPROVE_REQUEST', 'SOL-900001', ''],
  ['archiveFixtureInitiative', 'ARCHIVE_INITIATIVE', 'CISAM-900002',
    'Retirada ficticia solicitada por la universidad'],
  ['approveFixtureInitiative', 'APPROVE_INITIATIVE', 'CISAM-900001', '']
]) {
  document.getElementById(button).onclick = () => {
    if (!confirm('¿Aplicar ' + decision + ' a ' + caseId + ' en el libro ficticio?')) return;
    const operationId = crypto.randomUUID();
    document.getElementById('cisamOperationId').value = operationId;
    busy(true); result.textContent = 'Comprobando…';
    google.script.run.withSuccessHandler(show).withFailureHandler(fail)
      .phase0ResolveCisamFixture(decision, caseId, reason, operationId);
  };
}
document.getElementById('checkCisamOperation').onclick = () => {
  const operationId = document.getElementById('cisamOperationId').value.trim();
  if (!operationId) { result.textContent = 'Indique el identificador de operación.'; return; }
  busy(true); result.textContent = 'Consultando sin volver a escribir…';
  google.script.run.withSuccessHandler(show).withFailureHandler(fail)
    .phase0CisamOperationStatus(operationId);
};
document.getElementById('refreshCommittee').onclick = () => loadCommitteeList(false);
document.getElementById('readCommitteeCase').onclick = loadCommitteeCase;
committeeSelect.onchange = loadCommitteeCase;
for (const id of ['committeeType', 'committeeStatus', 'committeeUniversity', 'committeeSearch']) {
  document.getElementById(id).oninput = renderCommitteeList;
}
document.getElementById('resolveCommitteeCase').onclick = () => {
  const caseId = committeeSelect.value;
  if (!committeeCase || committeeCase.caseId !== caseId) {
    setCommitteeMessage('Consulte primero la ficha de ese expediente.', true); return;
  }
  const decision = committeeDecision.value;
  const reason = document.getElementById('committeeReason').value.trim();
  if (!committeeDecisions(committeeCase).some(option => option[0] === decision)) {
    setCommitteeMessage('Esta decisión no corresponde al estado de la ficha.', true); return;
  }
  if ((decision === 'Archivada' || decision === 'Rechazada') && !reason) {
    setCommitteeMessage('Indique un motivo para archivar o rechazar.', true); return;
  }
  const archiveRequest = committeeValue(committeeCase, 'Tipo de solicitud') ===
    'Solicitar el archivo de una iniciativa';
  const effect = caseId.startsWith('CISAM-') ? 'Estado: ' + decision +
    '; Publicar: ' + (decision === 'Aprobada' ? 'Sí' : 'No') :
    'Estado de la solicitud: ' + decision +
    (decision === 'Aprobada' ? archiveRequest ?
      '; la iniciativa quedará Archivada y Publicar: No' :
      '; se aplicarán los campos comparados en la ficha' : '; la iniciativa no cambiará');
  if (!confirm('¿Resolver ' + caseId + '?\\n' + effect + '\\nEsta acción se enviará una sola vez.')) return;
  const operationId = crypto.randomUUID();
  document.getElementById('committeeOperationId').value = operationId;
  const expectedHash = committeeCase.expectedHash;
  const expectedMasterHash = committeeCase.expectedMasterHash;
  busy(true); setCommitteeMessage('Enviando decisión una sola vez…');
  google.script.run.withSuccessHandler(data => {
    show(data);
    committeeCase = null; document.getElementById('committeeCard').hidden = true;
    if (data.ok && data.state === 'applied') {
      setCommitteeMessage('Decisión aplicada. Operación: ' + operationId +
        (data.selectorSync === 'pending' ? '\\nLa sincronización del selector está pendiente.' : ''));
    } else if (data.transport || data.state === 'unconfirmed') {
      setCommitteeMessage('Resultado sin confirmar. Consulte la operación ' + operationId +
        ' antes de intentar otra acción.', true);
    } else {
      setCommitteeMessage(data.error || 'La decisión no se aplicó. Vuelva a consultar la ficha.', true);
    }
    if (data.ok && data.state === 'applied') loadCommitteeList(true);
  }).withFailureHandler(error => {
    fail(error); setCommitteeMessage('Respuesta no recibida. Consulte la operación ' + operationId +
      ' antes de intentar otra acción.', true);
  }).phase0CommitteeResolve(caseId, decision, reason, expectedHash, expectedMasterHash, operationId);
};
document.getElementById('checkCommitteeOperation').onclick = () => {
  const operationId = document.getElementById('committeeOperationId').value.trim();
  if (!operationId) { setCommitteeMessage('Indique el identificador de operación.', true); return; }
  busy(true); setCommitteeMessage('Consultando resultado sin volver a escribir…');
  google.script.run.withSuccessHandler(data => {
    show(data); setCommitteeMessage(data.ok ? 'Estado de la operación: ' + data.state :
      data.error || 'No se pudo confirmar el resultado.', !data.ok);
  }).withFailureHandler(error => {
    fail(error); setCommitteeMessage(error && error.message || 'No se pudo consultar la operación.', true);
  })
    .phase0CommitteeOperationStatus(operationId);
};
document.getElementById('refresh').onclick = () => {
  busy(true); result.textContent = 'Comprobando…';
  google.script.run.withSuccessHandler(show).withFailureHandler(fail)
    .phase0MemberStatus(document.getElementById('member').value);
};
document.getElementById('grant').onclick = () => {
  if (confirm('¿Conceder lectura de este archivo ficticio a nsempere@umh.es?')) run('phase0GrantReader');
};
document.getElementById('revoke').onclick = () => {
  if (confirm('¿Retirar lectura de este archivo ficticio a nsempere@umh.es?')) run('phase0RevokeReader');
};
for (const [button, role, enabled] of [
  ['grantResolve', 'resolve', true], ['revokeResolve', 'resolve', false],
  ['grantAdmin', 'admin', true], ['revokeAdmin', 'admin', false]
]) {
  document.getElementById(button).onclick = () => {
    const operation = enabled ? 'activar' : 'desactivar';
    const target = document.getElementById('member').value;
    if (!confirm('¿' + operation + ' ' + role + ' para ' + target + ' en la prueba?')) return;
    busy(true); result.textContent = 'Comprobando…';
    google.script.run.withSuccessHandler(show).withFailureHandler(fail).phase0SetRole(role, enabled, target);
  };
}
google.script.run.withSuccessHandler(data => {
  if (!data.ok) { identity.textContent = data.error || 'Acceso no disponible.'; show(data); return; }
  identity.textContent = 'Cuenta: ' + data.actor + (data.admin ? ' · administradora de prueba' : ' · sin administración');
  committeeCanResolve = data.resolve === true;
  caseActions.hidden = false;
  cisamFixtureActions.hidden = false;
  committeeActions.hidden = !data.committeeReady;
  actions.hidden = !data.admin || !data.ready;
  show(data);
  if (data.committeeReady) loadCommitteeList();
}).withFailureHandler(fail).phase0Status();
</script></body></html>`).setTitle('CISAM · Comité de revisión');
}

function phase0Status() { return phase0CallBackend_('status'); }
function phase0MemberStatus(target) { return phase0CallBackend_('memberStatus', { target: target }); }
function phase0GrantReader() { return phase0CallBackend_('grantReader'); }
function phase0RevokeReader() { return phase0CallBackend_('revokeReader'); }
function phase0SetRole(role, enabled, target) { return phase0CallBackend_('setRole', { role: role, enabled: enabled, target: target }); }
function phase0ListCases() { return phase0CallBackend_('caseList'); }
function phase0ListCisamFixture() { return phase0CallBackend_('cisamFixtureList'); }
function phase0ResolveCisamFixture(decision, caseId, reason, operationId) {
  if (typeof operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(operationId)) {
    return { ok: false, error: 'Identificador de operación no válido.' };
  }
  const result = phase0CallBackend_('cisamFixtureResolve',
    { decision: decision, caseId: caseId, reason: reason, operationId: operationId });
  if (!result.ok && result.transport) {
    const checked = phase0CallBackend_('cisamFixtureOperationStatus', { operationId: operationId });
    if (checked.ok && checked.state !== 'unknown') return Object.assign(checked, { recovered: true });
    return Object.assign(result, { operationId: operationId, state: 'unconfirmed' });
  }
  return Object.assign(result, { operationId: operationId });
}
function phase0CisamOperationStatus(operationId) {
  return phase0CallBackend_('cisamFixtureOperationStatus', { operationId: operationId });
}
function phase0CommitteeCase(caseId) {
  return phase0CallBackend_('committeeCase', { caseId: caseId });
}
function phase0CommitteeList() {
  return phase0CallBackend_('committeeList');
}
function phase0CommitteeResolve(caseId, decision, reason, expectedHash, expectedMasterHash, operationId) {
  if (typeof operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(operationId)) {
    return { ok: false, error: 'Identificador de operación no válido.' };
  }
  const result = phase0CallBackend_('committeeResolve', {
    caseId: caseId, decision: decision, reason: reason,
    expectedHash: expectedHash, expectedMasterHash: expectedMasterHash,
    operationId: operationId
  });
  if (!result.ok && result.transport) {
    const checked = phase0CallBackend_('committeeOperationStatus', { operationId: operationId });
    if (checked.ok && checked.state !== 'unknown') return Object.assign(checked, { recovered: true });
    return Object.assign(result, { operationId: operationId, state: 'unconfirmed' });
  }
  return Object.assign(result, { operationId: operationId });
}
function phase0CommitteeOperationStatus(operationId) {
  return phase0CallBackend_('committeeOperationStatus', { operationId: operationId });
}
function phase0ApproveCase(operationId) {
  if (typeof operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(operationId)) {
    return { ok: false, error: 'Identificador de operación no válido.' };
  }
  const result = phase0CallBackend_('caseResolve', {
    caseId: 'F0-002', decision: 'APROBADA', expectedVersion: 1, operationId: operationId
  });
  if (!result.ok && result.transport) {
    const checked = phase0CallBackend_('caseOperationStatus', { operationId: operationId });
    if (checked.ok && checked.state !== 'unknown') return Object.assign(checked, { recovered: true });
    return Object.assign(result, { operationId: operationId, state: 'unconfirmed' });
  }
  return Object.assign(result, { operationId: operationId });
}
function phase0OperationStatus(operationId) {
  return phase0CallBackend_('caseOperationStatus', { operationId: operationId });
}

function phase0CallBackend_(action, details) {
  const first = phase0CallBackendOnce_(action, details);
  if (first.ok || !first.transport ||
      ['status', 'caseList', 'cisamFixtureList', 'committeeCase', 'committeeList', 'caseOperationStatus', 'cisamFixtureOperationStatus', 'committeeOperationStatus', 'memberStatus', 'readerStatus'].indexOf(action) === -1) {
    return first;
  }
  const second = phase0CallBackendOnce_(action, details);
  if (second.ok) return Object.assign(second, { readRetry: true, firstTransport: first.transport });
  return Object.assign(second, { firstTransport: first.transport });
}

function phase0CallBackendOnce_(action, details) {
  const actor = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  if (!actor) return { ok: false, error: 'No se pudo identificar la cuenta visitante.' };
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('PHASE0_BACKEND_URL');
  const secret = props.getProperty('PHASE0_BRIDGE_SECRET');
  if (!url || !secret) return { ok: false, error: 'Falta la configuración de la prueba.' };
  const payloadJson = JSON.stringify({
    version: 1, action: action, actor: actor,
    target: ['status', 'caseList', 'caseResolve', 'caseOperationStatus', 'cisamFixtureList', 'cisamFixtureResolve', 'cisamFixtureOperationStatus', 'committeeList'].indexOf(action) !== -1 ? undefined :
      ((action === 'setRole' || action === 'memberStatus') ? details && details.target : 'nsempere@umh.es'),
    role: details && details.role, enabled: details && details.enabled,
    caseId: details && details.caseId, decision: details && details.decision,
    reason: details && details.reason,
    expectedHash: details && details.expectedHash,
    expectedMasterHash: details && details.expectedMasterHash,
    expectedVersion: details && details.expectedVersion,
    operationId: details && details.operationId,
    timestamp: Date.now(), nonce: Utilities.getUuid()
  });
  const signature = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(payloadJson, secret)
  );
  let first;
  try {
    first = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json',
      payload: JSON.stringify({ payloadJson: payloadJson, signature: signature }),
      followRedirects: false, muteHttpExceptions: true
    });
  } catch (_) {
    return { ok: false, error: 'No se pudo contactar al servidor.',
      transport: { stage: 'entry_exception' } };
  }
  const entryStatus = first.getResponseCode();
  let response = first;
  let redirectHost = '';
  if (entryStatus === 302 || entryStatus === 303) {
    const headers = first.getHeaders();
    const location = headers.Location || headers.location || '';
    redirectHost = (String(location).match(/^https:\/\/([^/?#]+)/) || [])[1] || '';
    if (!/^https:\/\/script\.googleusercontent\.com\//.test(location)) {
      return { ok: false, error: 'Redirección del servidor no reconocida.',
        transport: { entryStatus: entryStatus, stage: 'redirect_validation' } };
    }
    try {
      response = UrlFetchApp.fetch(location, { method: 'get', followRedirects: false, muteHttpExceptions: true });
    } catch (_) {
      return { ok: false, error: 'No se pudo leer la respuesta del servidor.',
        transport: { entryStatus: entryStatus, stage: 'content_exception' } };
    }
  }
  const status = response.getResponseCode();
  if (status !== 200) {
    const headers = response.getHeaders();
    const nextLocation = headers.Location || headers.location || '';
    const nextHost = (String(nextLocation).match(/^https:\/\/([^/?#]+)/) || [])[1] || '';
    return { ok: false, error: 'Servidor HTTP ' + status + '.',
      transport: { entryStatus: entryStatus, contentStatus: status,
        stage: response === first ? 'entry' : 'content', redirectHost: redirectHost,
        nextHost: nextHost } };
  }
  try { return JSON.parse(response.getContentText()); }
  catch (_) { return { ok: false, error: 'Respuesta no válida del servidor.',
    transport: { entryStatus: entryStatus, contentStatus: status, stage: 'parse' } }; }
}
