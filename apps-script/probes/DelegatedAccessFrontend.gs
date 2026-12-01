/**
 * Fase 0, proyecto A: identidad del visitante y llamada firmada al proyecto B.
 * Solo devuelve datos ficticios de diagnóstico. No accede a hojas ni a Drive.
 * Despliegue previsto: ejecutar como usuario que accede; cualquier cuenta Google.
 * Propiedades necesarias: PHASE0_BACKEND_URL y PHASE0_BRIDGE_SECRET.
 */
function doGet() {
  try {
    const actor = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
    if (!actor) throw new Error('No se pudo identificar la cuenta visitante.');
    const result = phase0CallBackend_('status', actor);
    return phase0Json_(result);
  } catch (error) {
    return phase0Json_({ ok: false, error: String(error.message || error) });
  }
}

function phase0CallBackend_(action, actor) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('PHASE0_BACKEND_URL');
  const secret = props.getProperty('PHASE0_BRIDGE_SECRET');
  if (!url || !secret) throw new Error('Falta la configuración del puente de prueba.');
  const payloadJson = JSON.stringify({
    version: 1,
    action: action,
    actor: actor,
    timestamp: Date.now(),
    nonce: Utilities.getUuid()
  });
  const signature = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(payloadJson, secret)
  );
  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ payloadJson: payloadJson, signature: signature }),
    followRedirects: true,
    muteHttpExceptions: true
  });
  const status = response.getResponseCode();
  if (status !== 200) {
    const headers = response.getHeaders();
    const contentType = String(headers['Content-Type'] || headers['content-type'] || '').split(';')[0];
    throw new Error('Servidor HTTP ' + status + (contentType ? ' (' + contentType + ')' : '') + '.');
  }
  const result = JSON.parse(response.getContentText());
  if (!result.ok) throw new Error(result.error || 'Petición rechazada.');
  return result;
}

function phase0Json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
