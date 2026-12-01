/**
 * Registro aislado de roles para la prueba de fase 0. No contiene datos CISAM.
 * Solo tres cuentas explícitas pueden cambiarse desde la interfaz de prueba.
 * La inicialización se ejecuta una vez por el propietario antes del despliegue.
 */
const PHASE0_ROLES_PROPERTY = 'PHASE0_ROLES';

function phase0InitializeRoles() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty(PHASE0_ROLES_PROPERTY)) throw new Error('Los roles ya están inicializados.');
  const roles = {
    'jsarabia@umh.es': { admin: true, resolve: false },
    'j.sarabia.marin@gmail.com': { admin: true, resolve: false }
  };
  props.setProperty(PHASE0_ROLES_PROPERTY, JSON.stringify(roles));
  console.log('Registro de roles de prueba inicializado con dos administradores.');
}

function phase0ReadRoles_() {
  const raw = PropertiesService.getScriptProperties().getProperty(PHASE0_ROLES_PROPERTY);
  if (!raw) throw new Error('Falta inicializar el registro de roles.');
  const roles = JSON.parse(raw);
  if (!roles || typeof roles !== 'object' || Array.isArray(roles)) {
    throw new Error('Registro de roles no válido.');
  }
  return roles;
}

function phase0MemberStatus_(target) {
  const roles = phase0ReadRoles_();
  const member = roles[target] || {};
  return {
    ok: true, target: target, reader: target === PHASE0_TARGET ? phase0HasReader_() : null,
    admin: Boolean(member.admin), resolve: Boolean(member.resolve)
  };
}

function phase0SetRole_(payload) {
  if (payload.role !== 'admin' && payload.role !== 'resolve') throw new Error('Rol no permitido.');
  if (typeof payload.enabled !== 'boolean') throw new Error('Estado de rol no válido.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const roles = phase0ReadRoles_();
    if (!roles[payload.actor] || !roles[payload.actor].admin) {
      throw new Error('La administración ya no está activa.');
    }
    if (payload.actor === payload.target) throw new Error('No se permite cambiar el rol propio.');
    const current = roles[payload.target] || { admin: false, resolve: false };
    const before = Boolean(current[payload.role]);
    if (payload.enabled && payload.role === 'admin' && payload.target === PHASE0_TARGET && !phase0HasReader_()) {
      throw new Error('La cuenta debe tener lectura antes de activar el rol.');
    }
    if (payload.enabled && payload.role === 'resolve') {
      const committeeSource = props.getProperty('CISAM_COMMITTEE_SOURCE_ID');
      if (committeeSource) cisamCommitteeVerifySource_();
      const hasAccess = committeeSource ?
        cisamCommitteeHasSourceAccess_(payload.target) : phase0HasCaseAccess_(payload.target);
      if (!hasAccess) throw new Error('La cuenta debe tener lectura de los expedientes ficticios.');
    }
    // Las dos cuentas administradoras iniciales son excepciones de esta prueba:
    // no se comparte con ellas el archivo ficticio para administrar sus roles.
    if (payload.role === 'admin' && !payload.enabled && before) {
      const otherAdmins = Object.keys(roles).filter(function (email) {
        return email !== payload.target && roles[email] && roles[email].admin;
      });
      if (otherAdmins.length === 0) throw new Error('No se puede retirar al último administrador.');
    }
    const auditKey = 'PHASE0_AUDIT_' + payload.nonce;
    const audit = {
      at: new Date().toISOString(), actor: payload.actor, target: payload.target,
      action: 'setRole', role: payload.role, before: before,
      requested: payload.enabled, result: 'pending'
    };
    props.setProperty(auditKey, JSON.stringify(audit));
    current[payload.role] = payload.enabled;
    roles[payload.target] = current;
    props.setProperty(PHASE0_ROLES_PROPERTY, JSON.stringify(roles));
    const after = Boolean(phase0ReadRoles_()[payload.target][payload.role]);
    audit.after = after;
    audit.result = after === payload.enabled ? 'verified' : 'needs_reconciliation';
    props.setProperty(auditKey, JSON.stringify(audit));
    if (after !== payload.enabled) throw new Error('El cambio de rol no se ha podido verificar.');
    return {
      ok: true, target: payload.target, role: payload.role,
      enabled: after, changed: before !== after
    };
  } finally {
    lock.releaseLock();
  }
}
