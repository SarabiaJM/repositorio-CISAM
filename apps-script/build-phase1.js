const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const bundles = {
  'Phase1Core.gs': [
    'probes/DelegatedPermissionsBackend.gs',
    'probes/DelegatedRolesBackend.gs'
  ],
  'Phase1Committee.gs': [
    'CisamSchema.gs',
    'CommitteeDecisionPlans.gs',
    'CommitteeOperationJournal.gs',
    'CommitteeRestSnapshot.gs',
    'CommitteeRestWrite.gs',
    'CommitteeRestService.gs',
    'probes/Phase1CommitteeFixture.gs'
  ],
  'Phase1Frontend.gs': ['probes/DelegatedPermissionsFrontend.gs']
};

for (const [output, inputs] of Object.entries(bundles)) {
  const contents = inputs.map(input => fs.readFileSync(path.join(root, input), 'utf8')
    .replace(/\r\n/g, '\n').trimEnd()).join('\n\n\n') + '\n';
  fs.writeFileSync(path.join(root, 'dist', output), contents, 'utf8');
  console.log(output + ': ' + inputs.length + ' fuentes');
}

const read = (input) => fs.readFileSync(path.join(root, input), 'utf8').replace(/\r\n/g, '\n');
const config = read('Config.gs');
const submission = read('FormSubmit.gs');
const workflow = read('ReviewWorkflow.gs')
  .replaceAll('PropertiesService.getScriptProperties().getProperty(CISAM_CFG.PROPERTIES.SPREADSHEET_ID)',
    'PHASE1_FULL_MENU_BOOK')
  .replace('const email = Session.getActiveUser().getEmail();',
    "let email = '';\n  try { email = Session.getActiveUser().getEmail(); } catch (_) { /* Se pide identificación. */ }");
const menu = [
  read('CisamSchema.gs'),
  read('CommitteeDecisionPlans.gs'),
  config.slice(config.indexOf('function cisamHeaderMap_'), config.indexOf('function cisamBatchUpdate_')),
  config.slice(config.indexOf('function cisamEnsureRows_')),
  submission.slice(submission.indexOf('function cisamFindMasterRowById_'),
    submission.indexOf('function cisamRegisterProcessingError_')),
  workflow,
  read('probes/Phase1FullMenuFixture.gs')
].map((source) => source.trimEnd()).join('\n\n') + '\n';
require('node:vm').compileFunction(menu, [], { filename: 'Phase1FullMenu.gs' });
fs.writeFileSync(path.join(root, 'dist', 'Phase1FullMenu.gs'), menu, 'utf8');
console.log('Phase1FullMenu.gs: menú vinculado a la copia ficticia');

const adapterStart = menu.indexOf('/** Adaptador exclusivo de la copia,');
const adapterEnd = menu.indexOf('function phase1FullMenuWriteText_', adapterStart);
if (adapterStart < 0 || adapterEnd < 0) throw new Error('No se localizó el adaptador del menú ficticio.');
const directMenu = (menu.slice(0, adapterStart) +
  read('probes/Phase1DirectMenuApi.gs') + '\n\n' + menu.slice(adapterEnd))
  .replaceAll('CAMBIO-910004', 'CAMBIO-910006')
  .replaceAll('Descripción ficticia aprobada desde el menú tras el relevo.',
    'Descripción ficticia aprobada mediante la API directa del menú.');
require('node:vm').compileFunction(directMenu, [], { filename: 'Phase1DirectMenu.gs' });
fs.writeFileSync(path.join(root, 'dist', 'Phase1DirectMenu.gs'), directMenu, 'utf8');
console.log('Phase1DirectMenu.gs: llamada directa a Sheets API, pendiente de habilitar servicio y acceso');

const rcDirectory = path.join(root, 'dist', 'candidate-rc1');
fs.mkdirSync(rcDirectory, { recursive: true });
const rcCommittee = fs.readFileSync(path.join(root, 'dist', 'Phase1Committee.gs'), 'utf8') +
  '\n' + read('probes/Phase1ReleaseCandidate.gs') + '\n' + read('CommitteeFormsSync.gs');
require('node:vm').compileFunction(rcCommittee, [], { filename: 'RC1Committee.gs' });
const candidateFiles = {
  'Committee.gs': rcCommittee,
  'Menu.gs': directMenu,
  'Frontend.gs': read('probes/DelegatedPermissionsFrontend.gs')
};
const hashes = {};
for (const [name, source] of Object.entries(candidateFiles)) {
  fs.writeFileSync(path.join(rcDirectory, name), source, 'utf8');
  hashes[name] = require('node:crypto').createHash('sha256').update(source).digest('hex');
}
fs.writeFileSync(path.join(rcDirectory, 'sha256.json'), JSON.stringify(hashes, null, 2) + '\n');
console.log('candidate-rc1: componentes y huellas SHA-256 generados');
