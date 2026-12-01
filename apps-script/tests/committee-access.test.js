const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const context = vm.createContext({});
vm.runInContext(['CisamSchema.gs', 'CommitteeRestSnapshot.gs']
  .map(name => fs.readFileSync(path.join(root, name), 'utf8')).join('\n'), context);
let calls = 0;
context.phase0DriveRequest_ = (_, endpoint) => {
  calls++;
  return endpoint.includes('pageToken=next')
    ? { permissions: [{ type: 'user', role: 'reader', emailAddress: 'person@example.org' }] }
    : { permissions: [{ type: 'group', role: 'reader', emailAddress: 'group@example.org' }],
      nextPageToken: 'next' };
};
assert.equal(context.cisamCommitteeHasFileAccess_('ficticio', 'person@example.org'), true);
assert.equal(calls, 2);
assert.equal(context.cisamCommitteeHasFileAccess_('ficticio', 'unknown@example.org'), false);
context.phase0DriveRequest_ = () => ({ permissions: [
  { type: 'user', role: 'commenter', emailAddress: 'person@example.org' }
] });
assert.equal(context.cisamCommitteeHasFileAccess_('ficticio', 'PERSON@example.org'), true);
context.phase0DriveRequest_ = () => ({ permissions: [
  { type: 'user', role: 'reader', emailAddress: 'person@example.org', deleted: true }
] });
assert.equal(context.cisamCommitteeHasFileAccess_('ficticio', 'person@example.org'), false);
context.phase0DriveRequest_ = () => ({ permissions: [], nextPageToken: 'repeat' });
assert.throws(() => context.cisamCommitteeHasFileAccess_('ficticio', 'person@example.org'), /repetida/);
console.log('Permisos paginados, comentarista, baja y grupos sin pertenencia acreditada: correctos.');
