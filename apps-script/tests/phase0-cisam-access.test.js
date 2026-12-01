const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const base = path.resolve(__dirname, '..', 'probes');
const source = ['Phase0CisamFixture.gs', 'Phase0CisamAccess.gs']
  .map((name) => fs.readFileSync(path.join(base, name), 'utf8')).join('\n');
const context = {
  PHASE0_ROLE_TARGETS: ['jsarabia@umh.es', 'j.sarabia.marin@gmail.com', 'nsempere@umh.es'],
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'fixture-test-id-1234567890' }) }
};
vm.createContext(context);
vm.runInContext(source, context);
const spec = JSON.parse(vm.runInContext('JSON.stringify(phase0FixtureSpecification_())', context));
const id = 'fixture-test-id-1234567890';
const permissions = [{ type: 'user', role: 'owner', emailAddress: 'jsarabia@umh.es' }];
context.phase0DriveRequest_ = (_, route) => route.includes('/permissions')
  ? { permissions } : { id, name: 'CISAM fase 0 - esquema y expedientes ficticios',
    mimeType: 'application/vnd.google-apps.spreadsheet', trashed: false,
    owners: [{ emailAddress: 'jsarabia@umh.es' }] };
context.phase0SheetsRequest_ = (_, route) => {
  if (route.includes('?fields=spreadsheetId')) return {
    spreadsheetId: id, properties: { title: 'CISAM fase 0 - esquema y expedientes ficticios' },
    sheets: spec.map(({ name, headers }) => ({ properties: {
      title: name, gridProperties: { columnCount: headers.length }
    } }))
  };
  const item = spec.find(({ name }) => route.includes(encodeURIComponent(name + '!')));
  assert.ok(item, route);
  return { values: [item.headers, ...item.rows] };
};

assert.throws(() => context.phase0ListCisamFixture_('j.sarabia.marin@gmail.com'),
  /Sin permiso de consulta/);
const owner = context.phase0ListCisamFixture_('jsarabia@umh.es');
assert.equal(owner.ok, true);
assert.deepEqual(JSON.parse(JSON.stringify(owner.initiatives.map(({ status, publish }) =>
  [status, publish]))), [['Pendiente', 'No'], ['Aprobada', 'Sí']]);
assert.equal(owner.requests[0].status, 'Pendiente');
permissions.push({ type: 'user', role: 'reader', emailAddress: 'j.sarabia.marin@gmail.com' });
assert.equal(context.phase0ListCisamFixture_('j.sarabia.marin@gmail.com').ok, true);
permissions.push({ type: 'anyone', role: 'reader' });
assert.throws(() => context.phase0ListCisamFixture_('jsarabia@umh.es'),
  /permisos no previstos/);
