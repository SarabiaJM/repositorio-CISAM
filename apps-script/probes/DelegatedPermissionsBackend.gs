/**
 * Fase 0: servidor de permisos de un único archivo ficticio creado por esta app.
 * Sustituye al backend de diagnóstico cuando se autorice su despliegue.
 * Ámbitos explícitos: drive.file y script.external_request.
 * Propiedades: PHASE0_BRIDGE_SECRET, PHASE0_ROLES, PHASE0_TEST_FILE_ID.
 * La única cuenta cuyo acceso se puede cambiar es nsempere@umh.es.
 */
const PHASE0_TARGET = 'nsempere@umh.es';
const PHASE0_ROLE_TARGETS = ['nsempere@umh.es', 'j.sarabia.marin@gmail.com', 'jsarabia@umh.es'];
const PHASE0_FILE_NAME = 'CISAM fase 0 - prueba de permisos sin datos';
const PHASE0_FILE_PROPERTY = 'PHASE0_TEST_FILE_ID';

function doPost(e) {
  try {
    const envelope = JSON.parse(e && e.postData && e.postData.contents || '{}');
    const payload = phase0VerifyEnvelope_(envelope);
    const admin = phase0IsAdmin_(payload.actor);
    if (payload.action === 'status') {
      return phase0BackendJson_({
        ok: true,
        actor: payload.actor,
        admin: admin,
        resolve: Boolean((phase0ReadRoles_()[payload.actor] || {}).resolve),
        ready: admin ? Boolean(phase0FileId_()) : undefined,
        committeeReady: Boolean(PropertiesService.getScriptProperties().getProperty('CISAM_COMMITTEE_SOURCE_ID') &&
          PropertiesService.getScriptProperties().getProperty('CISAM_COMMITTEE_JOURNAL_ID'))
      });
    }
    if (payload.action === 'caseList') {
      return phase0BackendJson_(phase0ListCases_(payload.actor));
    }
    if (payload.action === 'cisamFixtureList') {
      return phase0BackendJson_(phase0ListCisamFixture_(payload.actor));
    }
    if (payload.action === 'committeeCase') {
      return phase0BackendJson_(cisamCommitteeCase_(payload.caseId, payload.actor));
    }
    if (payload.action === 'committeeList') {
      return phase0BackendJson_(cisamCommitteeList_(payload.actor));
    }
    if (payload.action === 'committeeOperationStatus') {
      return phase0BackendJson_(cisamCommitteeBackendStatus_(payload));
    }
    if (payload.action === 'committeeResolve') {
      return phase0BackendJson_(cisamCommitteeBackendResolve_(payload));
    }
    if (payload.action === 'cisamFixtureOperationStatus') {
      return phase0BackendJson_(phase0CisamOperationStatus_(payload));
    }
    if (payload.action === 'cisamFixtureResolve') {
      return phase0BackendJson_(phase0ResolveCisamFixture_(payload));
    }
    if (payload.action === 'caseOperationStatus') {
      return phase0BackendJson_(phase0CaseOperationStatusV3_(payload));
    }
    if (payload.action === 'caseResolve') {
      return phase0BackendJson_(phase0ResolveCaseV3_(payload));
    }
    if (!admin) throw new Error('La cuenta no tiene permiso de administración.');
    if (payload.action === 'setRole' || payload.action === 'memberStatus') {
      if (PHASE0_ROLE_TARGETS.indexOf(payload.target) === -1) {
        throw new Error('Cuenta fuera de la prueba autorizada.');
      }
    } else if (payload.target !== PHASE0_TARGET) {
      throw new Error('Cuenta fuera de la prueba autorizada.');
    }
    if (payload.action === 'memberStatus') {
      return phase0BackendJson_(phase0MemberStatus_(payload.target));
    }
    if (payload.actor === payload.target) throw new Error('No se permite gestionar el acceso propio.');
    if (payload.action === 'setRole') {
      return phase0BackendJson_(phase0SetRole_(payload));
    }
    if (payload.action === 'readerStatus') {
      return phase0BackendJson_({ ok: true, target: PHASE0_TARGET, reader: phase0HasReader_() });
    }
    if (payload.action !== 'grantReader' && payload.action !== 'revokeReader') {
      throw new Error('Operación no permitida.');
    }
    return phase0BackendJson_(phase0ChangeReader_(payload));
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
  if (payload.version !== 1 ||
      ['status', 'caseList', 'caseResolve', 'caseOperationStatus', 'cisamFixtureList', 'cisamFixtureResolve', 'cisamFixtureOperationStatus', 'committeeCase', 'committeeList', 'committeeResolve', 'committeeOperationStatus', 'memberStatus', 'setRole', 'readerStatus', 'grantReader', 'revokeReader'].indexOf(payload.action) === -1 ||
      typeof payload.actor !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.actor) ||
      typeof payload.timestamp !== 'number' ||
      Math.abs(Date.now() - payload.timestamp) > 120000 ||
      typeof payload.nonce !== 'string' || !/^[0-9a-f-]{36}$/i.test(payload.nonce) ||
      (['status', 'caseList', 'caseResolve', 'caseOperationStatus', 'cisamFixtureList', 'cisamFixtureResolve', 'cisamFixtureOperationStatus', 'committeeCase', 'committeeList', 'committeeResolve', 'committeeOperationStatus'].indexOf(payload.action) === -1 &&
        (typeof payload.target !== 'string' || PHASE0_ROLE_TARGETS.indexOf(payload.target) === -1)) ||
      (['caseResolve', 'caseOperationStatus', 'cisamFixtureResolve', 'cisamFixtureOperationStatus', 'committeeResolve', 'committeeOperationStatus'].indexOf(payload.action) !== -1 &&
        (typeof payload.operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(payload.operationId))) ||
      (['committeeCase', 'committeeResolve'].indexOf(payload.action) !== -1 &&
        (typeof payload.caseId !== 'string' || !/^(CISAM|CAMBIO)-\d+$/.test(payload.caseId))) ||
      (['readerStatus', 'grantReader', 'revokeReader'].indexOf(payload.action) !== -1 &&
        payload.target !== PHASE0_TARGET)) {
    throw new Error('Petición no válida o caducada.');
  }
  if (['grantReader', 'revokeReader', 'setRole', 'caseResolve', 'cisamFixtureResolve', 'committeeResolve'].indexOf(payload.action) !== -1) {
    phase0RememberNonce_(payload.nonce, payload.timestamp);
  }
  return payload;
}

function phase0RememberNonce_(nonce, timestamp) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const now = Date.now();
    const list = JSON.parse(props.getProperty('PHASE0_NONCES') || '[]')
      .filter(function (item) { return now - item.timestamp < 600000; });
    if (list.some(function (item) { return item.nonce === nonce; })) throw new Error('Petición repetida.');
    if (list.length >= 100) throw new Error('Límite temporal de peticiones alcanzado.');
    list.push({ nonce: nonce, timestamp: timestamp });
    props.setProperty('PHASE0_NONCES', JSON.stringify(list));
  } finally {
    lock.releaseLock();
  }
}

function phase0IsAdmin_(actor) {
  const roles = phase0ReadRoles_();
  return Boolean(roles[String(actor).toLowerCase()] && roles[String(actor).toLowerCase()].admin);
}

function phase0FileId_() {
  return PropertiesService.getScriptProperties().getProperty(PHASE0_FILE_PROPERTY);
}

/** Ejecutar una sola vez desde el editor con la cuenta propietaria. */
function phase0CreateTestFile() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty(PHASE0_FILE_PROPERTY)) throw new Error('El archivo de prueba ya está configurado.');
  const file = phase0DriveRequest_('post', '/files?fields=id,name,mimeType', {
    name: PHASE0_FILE_NAME,
    mimeType: 'text/plain',
    description: 'Archivo ficticio para probar altas y bajas del comité CISAM. No contiene datos CISAM.'
  });
  if (!file.id || file.name !== PHASE0_FILE_NAME) throw new Error('No se pudo verificar el archivo creado.');
  props.setProperty(PHASE0_FILE_PROPERTY, file.id);
  console.log('Archivo de prueba creado: ' + file.id);
}

function phase0CheckedFileId_() {
  const id = phase0FileId_();
  if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new Error('Falta el archivo ficticio de prueba.');
  const file = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) + '?fields=id,name,mimeType,trashed');
  if (file.id !== id || file.name !== PHASE0_FILE_NAME || file.mimeType !== 'text/plain' || file.trashed) {
    throw new Error('El archivo configurado no coincide con la prueba.');
  }
  return id;
}

function phase0ReaderPermission_() {
  const id = phase0CheckedFileId_();
  const result = phase0DriveRequest_('get', '/files/' + encodeURIComponent(id) +
    '/permissions?fields=nextPageToken,permissions(id,type,role,emailAddress)&pageSize=100');
  if (result.nextPageToken) throw new Error('Demasiados permisos en el archivo de prueba.');
  return (result.permissions || []).filter(function (permission) {
    return permission.type === 'user' &&
      String(permission.emailAddress || '').toLowerCase() === PHASE0_TARGET;
  });
}

function phase0HasReader_() {
  return phase0ReaderPermission_().some(function (permission) { return permission.role === 'reader'; });
}

function phase0ChangeReader_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    // El rol se comprueba de nuevo justo antes de tocar Drive.
    if (!phase0IsAdmin_(payload.actor)) throw new Error('La administración ya no está activa.');
    const id = phase0CheckedFileId_();
    const permissions = phase0ReaderPermission_();
    if (payload.action === 'revokeReader') {
      const roles = phase0ReadRoles_()[PHASE0_TARGET] || {};
      if (roles.admin || roles.resolve) {
        throw new Error('Desactive primero los roles de administración y resolución.');
      }
    }
    if (permissions.some(function (p) { return p.role !== 'reader'; })) {
      throw new Error('La cuenta tiene otro tipo de permiso; se requiere revisión manual.');
    }
    const before = permissions.length > 0;
    const desired = payload.action === 'grantReader';
    const audit = {
      at: new Date().toISOString(), actor: payload.actor, target: PHASE0_TARGET,
      action: payload.action, before: before, result: 'pending'
    };
    const auditKey = 'PHASE0_AUDIT_' + payload.nonce;
    PropertiesService.getScriptProperties().setProperty(auditKey, JSON.stringify(audit));
    try {
      if (desired && !before) {
        phase0DriveRequest_('post', '/files/' + encodeURIComponent(id) +
          '/permissions?sendNotificationEmail=false&fields=id', {
            type: 'user', role: 'reader', emailAddress: PHASE0_TARGET
          });
      } else if (!desired && before) {
        phase0DriveRequest_('delete', '/files/' + encodeURIComponent(id) +
          '/permissions/' + encodeURIComponent(permissions[0].id));
      }
      const after = phase0HasReader_();
      audit.after = after;
      audit.result = after === desired ? 'verified' : 'needs_reconciliation';
      PropertiesService.getScriptProperties().setProperty(auditKey, JSON.stringify(audit));
      if (after !== desired) throw new Error('El cambio no se ha podido verificar en Drive.');
      return { ok: true, target: PHASE0_TARGET, reader: after, changed: before !== after };
    } catch (error) {
      if (audit.result === 'pending') {
        audit.result = 'needs_reconciliation';
        audit.error = String(error.message || error).slice(0, 200);
        PropertiesService.getScriptProperties().setProperty(auditKey, JSON.stringify(audit));
      }
      throw error;
    }
  } finally {
    lock.releaseLock();
  }
}

function phase0DriveRequest_(method, path, body) {
  const options = {
    method: method,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    contentType: 'application/json',
    muteHttpExceptions: true
  };
  if (body !== undefined) options.payload = JSON.stringify(body);
  const response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3' + path, options);
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) {
    let message = '';
    try {
      const error = JSON.parse(response.getContentText()).error;
      message = String(error.message || error.status || '').slice(0, 180);
    } catch (_) {}
    throw new Error('Drive HTTP ' + status + (message ? ' (' + message + ')' : ''));
  }
  const content = response.getContentText();
  return content ? JSON.parse(content) : {};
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
