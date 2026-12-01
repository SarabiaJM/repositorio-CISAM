/**
 * Fase 0, proyecto B: verificación del puente entre proyectos.
 * No incluye todavía operaciones de Drive ni acceso a hojas.
 * Despliegue previsto: ejecutar como propietario; cualquier usuario.
 * Propiedad necesaria: PHASE0_BRIDGE_SECRET (igual que en proyecto A).
 * Mantener este archivo en un proyecto independiente del de producción.
 */
function doPost(e) {
  try {
    const envelope = JSON.parse(e && e.postData && e.postData.contents || '{}');
    const payload = phase0VerifyEnvelope_(envelope);
    if (payload.action !== 'status') throw new Error('Operación no permitida.');
    const admins = String(PropertiesService.getScriptProperties().getProperty('PHASE0_ADMINS') || '')
      .split(',').map(function (email) { return email.trim().toLowerCase(); }).filter(Boolean);
    return phase0BackendJson_({ ok: true, actor: payload.actor, admin: admins.indexOf(payload.actor) !== -1 });
  } catch (error) {
    return phase0BackendJson_({ ok: false, error: String(error.message || error) });
  }
}

function phase0VerifyEnvelope_(envelope) {
  if (!envelope || typeof envelope.payloadJson !== 'string' || typeof envelope.signature !== 'string') {
    throw new Error('Falta la firma.');
  }
  const secret = PropertiesService.getScriptProperties().getProperty('PHASE0_BRIDGE_SECRET');
  if (!secret) throw new Error('Falta la configuración del puente de prueba.');
  const expected = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(envelope.payloadJson, secret)
  );
  if (!phase0Equal_(expected, envelope.signature)) throw new Error('Firma no válida.');
  const payload = JSON.parse(envelope.payloadJson);
  if (payload.version !== 1 || payload.action !== 'status' ||
      typeof payload.actor !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.actor) ||
      typeof payload.timestamp !== 'number' ||
      Math.abs(Date.now() - payload.timestamp) > 120000 ||
      typeof payload.nonce !== 'string' || !/^[0-9a-f-]{36}$/i.test(payload.nonce)) {
    throw new Error('Petición no válida o caducada.');
  }
  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const key = 'phase0_nonce_' + payload.nonce;
    if (cache.get(key)) throw new Error('Petición repetida.');
    cache.put(key, '1', 600);
  } finally {
    lock.releaseLock();
  }
  return payload;
}

function phase0Equal_(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

function phase0BackendJson_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
