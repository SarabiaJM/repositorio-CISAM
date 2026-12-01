const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const source = ['CisamSchema.gs', 'Config.gs', 'Audit.gs']
  .map(name => fs.readFileSync(path.join(root, name), 'utf8')).join('\n');

function audit(options = {}) {
  const context = vm.createContext({});
  vm.runInContext(source, context);
  const config = vm.runInContext('CISAM_CFG', context);
  const headers = Array.from(config.MASTER_HEADERS);
  if (options.reordered !== false) {
    const valencian = headers.splice(25, 2);
    headers.splice(19, 0, ...valencian);
  }
  if (options.reverseHeaders) headers.reverse();
  const status = context.cisamColumnLetter_(headers.indexOf('Estado') + 1);
  const publish = context.cisamColumnLetter_(headers.indexOf('Publicar') + 1);
  const prefix = options.quoted ? "'INICIATIVAS'!" : 'INICIATIVAS!';
  const range = letter => options.absolute ? `$${letter}$2:$${letter}${options.bounded ? '$1000' : ''}` : `${letter}2:${letter}`;
  const formula = options.formula !== undefined ? options.formula :
    `=FILTER(HSTACK(REGEXREPLACE(A2:A;",";" | ");REGEXREPLACE(B2:B;",";" | ");REGEXREPLACE(C2:C;",";" | "));${prefix}${range(status)}="Aprobada";${prefix}${range(publish)}="Sí")`;
  const publicHeaders = Array.from(config.PUBLIC_HEADERS);
  if (options.leak) publicHeaders.push('Estado', 'Publicar', 'Observaciones_revisión');
  if (options.missingHeader) headers[headers.indexOf('Estado')] = 'Otro campo';
  const master = {
    getLastColumn: () => headers.length,
    getName: () => 'INICIATIVAS',
    getRange: () => ({ getDisplayValues: () => [headers] })
  };
  const publication = {
    getLastColumn: () => publicHeaders.length,
    getLastRow: () => options.rowCount === undefined ? 73 : options.rowCount + 1,
    getRange: address => address === 'A1' ? { getFormula: () => formula } :
      { getDisplayValues: () => [publicHeaders] }
  };
  const result = { initiatives: { publicableCount: 72 } };
  const issues = [];
  context.cisamAuditPublication_(publication, master, result, issues);
  return { result, issues, status, publish };
}

test('admite el orden original Estado=T y Publicar=U', () => {
  const out = audit({ reordered: false });
  assert.equal(out.status, 'T');
  assert.equal(out.publish, 'U');
  assert.deepEqual(out.issues, []);
});

test('admite el orden actual Estado=V y Publicar=W', () => {
  const out = audit();
  assert.equal(out.status, 'V');
  assert.equal(out.publish, 'W');
  assert.deepEqual(out.issues, []);
});

test('localiza las condiciones por encabezado tras otra reordenación', () => {
  const out = audit({ reverseHeaders: true });
  assert.notEqual(out.status, 'V');
  assert.notEqual(out.publish, 'W');
  assert.deepEqual(out.issues, []);
});

test('admite nombre de hoja entre comillas y referencias absolutas', () => {
  assert.deepEqual(audit({ quoted: true, absolute: true }).issues, []);
});

test('admite referencias absolutas con fila final', () => {
  assert.deepEqual(audit({ quoted: true, absolute: true, bounded: true }).issues, []);
});

test('rechaza T/U cuando los encabezados están en V/W', () => {
  const out = audit({ formula: '=FILTER(A2:U;INICIATIVAS!T2:T="Aprobada";INICIATIVAS!U2:U="Sí")' });
  assert.equal(out.result.publication.requiresApproved, false);
  assert.equal(out.result.publication.requiresPublishYes, false);
});

test('detecta la ausencia de la condición Publicar=Sí', () => {
  const out = audit({ formula: '=FILTER(A2:U;INICIATIVAS!V2:V="Aprobada")' });
  assert.equal(out.result.publication.requiresApproved, true);
  assert.equal(out.result.publication.requiresPublishYes, false);
});

test('rechaza un valor de Estado incorrecto', () => {
  const out = audit({ formula: '=FILTER(A2:U;INICIATIVAS!V2:V="Pendiente";INICIATIVAS!W2:W="Sí")' });
  assert.equal(out.result.publication.requiresApproved, false);
  assert.equal(out.result.publication.requiresPublishYes, true);
});

test('conserva la detección de columnas administrativas publicadas', () => {
  assert.ok(audit({ leak: true }).issues.some(message => message.includes('esquema público')));
});

test('conserva la detección de un número de filas incoherente', () => {
  assert.ok(audit({ rowCount: 73 }).issues.some(message => message.includes('no coincide')));
});

test('conserva la detección de fórmula vacía y transformaciones ausentes', () => {
  const out = audit({ formula: '' });
  assert.ok(out.issues.some(message => message.includes('no contiene la fórmula')));
  assert.equal(out.result.publication.keepsMultiResponseTransformations, false);
});

test('un encabezado obligatorio ausente produce una incidencia legible', () => {
  const out = audit({ missingHeader: true });
  assert.ok(out.issues.some(message => message.includes('Estado')));
});
