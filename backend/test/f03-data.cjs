const { createHash } = require('node:crypto');
const start = new Date('2026-01-01T00:00:00Z');
const T = new Date('2026-12-19T08:00:00+07:00'),
  H = new Date('2026-12-19T12:00:00+07:00');
const movedAt = new Date('2026-11-01T00:00:00Z');
const submittedAt = new Date('2026-12-01T03:00:00Z');
const people = {
  admin: 'Quản trị F03',
  dual: 'Nhân viên kiêm nhiệm',
  single: 'Nhân viên một vị trí',
  window: 'Kiêm nhiệm có thời hạn',
  empty: 'Chưa phân công',
  transfer: 'Chờ điều chuyển',
  moved: 'Đã điều chuyển',
  candidate: 'Chờ cấp vai trò',
  timed: 'Vai trò có thời hạn',
  revoke: 'Một nguồn quyền',
  both: 'Hai nguồn quyền',
  manager: 'Quản lý A',
  peer: 'Người duyệt khác tại A',
  bossb: 'Quản lý B',
  ownera: 'Người gửi A',
  ownerb: 'Người gửi B',
};
const email = (k) => 'qa.f03.' + k + '@example.com';
const passwordKey = (k) => 'F03_' + k.toUpperCase() + '_PASSWORD';
const id = {};
function ids(group, n, list) {
  id[group] = Object.fromEntries(
    list.map((key, i) => [
      key,
      'fa03' +
        String(n).padStart(2, '0') +
        String(i + 1).padStart(2, '0') +
        '-0000-4000-8000-000000000003',
    ]),
  );
}
ids('user', 1, Object.keys(people));
ids('unit', 2, ['C', 'A', 'B', 'A1']);
ids('position', 3, ['staff', 'lead', 'manager', 'director']);
const assignments = [
  ['admin', 'admin', 'C', 'director'],
  ['manager', 'manager', 'A', 'manager'],
  ['peer', 'peer', 'A', 'lead'],
  ['bossb', 'bossb', 'B', 'manager'],
  ...[
    'dual',
    'single',
    'window',
    'transfer',
    'candidate',
    'timed',
    'revoke',
    'both',
    'ownera',
  ].map((k) => [k, k, 'A']),
  ['ownerb', 'ownerb', 'B'],
  ['dualB', 'dual', 'B', 'lead', 'CONCURRENT'],
  ['windowB', 'window', 'B', 'lead', 'CONCURRENT', T, H],
  ['old', 'moved', 'A', 'staff', 'OFFICIAL', start, movedAt],
  ['moved', 'moved', 'B', 'lead', 'OFFICIAL', movedAt],
];
ids(
  'assignment',
  4,
  assignments.map((r) => r[0]),
);
const custom = {
  F03_ORG1: ['ORGANIZATION_VIEW'],
  F03_ORG2: ['ORGANIZATION_VIEW'],
  F03_USER: ['USER_VIEW'],
  F03_MANAGER: ['REQUEST_VIEW', 'REQUEST_APPROVE', 'TASK_RECEIVE'],
};
ids('role', 14, Object.keys(custom));
const grants = [
  ['admin', 'admin', 'SYSTEM_ADMIN'],
  ['dual', 'dual', 'F03_USER'],
  ['dualB', 'dualB', 'F03_ORG1'],
  ['timed', 'timed', 'F03_ORG1', T, H],
  ['revoke', 'revoke', 'F03_ORG1'],
  ['first', 'both', 'F03_ORG1'],
  ['second', 'both', 'F03_ORG2'],
  ...['manager', 'peer', 'bossb'].map((k) => [
    k,
    k,
    'F03_MANAGER',
    start,
    null,
    'ORGANIZATIONAL_UNIT',
  ]),
  ...['ownera', 'ownerb', 'moved'].map((k) => [k, k, 'REQUESTER']),
];
ids(
  'grant',
  5,
  grants.map((r) => r[0]),
);
const routes = [
  ['X', 'ownera', 'manager'],
  ['Z', 'ownera', 'peer'],
  ['Y', 'ownerb', 'bossb'],
];
for (const [i, g] of [
  'form',
  'workflow',
  'step',
  'request',
  'run',
  'task',
  'field',
].entries())
  ids(
    g,
    6 + i,
    routes.map((r) => r[0]),
  );
ids('file', 13, ['F']);
const fixtures = {
  organizationalUnit: [
    ['C', 'COMPANY'],
    ['A', 'DEPARTMENT', 'C'],
    ['B', 'DEPARTMENT', 'C'],
    ['A1', 'TEAM', 'A'],
  ].map(([k, type, p]) => ({
    id: id.unit[k],
    type,
    parentId: id.unit[p] ?? null,
    name: 'F03 ' + k,
    status: 'ACTIVE',
  })),
  position: Object.entries(id.position).map(([k, v], i) => ({
    id: v,
    name: 'F03 ' + k,
    type: ['STAFF', 'LEADER', 'MANAGER', 'EXECUTIVE'][i],
    status: 'ACTIVE',
  })),
  user: Object.entries(people).map(([k, fullName]) => ({
    id: id.user[k],
    email: email(k),
    fullName,
    status: 'ACTIVE',
    temporaryPasswordExpiresAt: null,
  })),
  employeeAssignment: assignments.map(
    ([
      k,
      u,
      d,
      p = 'staff',
      type = 'OFFICIAL',
      startedAt = start,
      endedAt = null,
    ]) => ({
      id: id.assignment[k],
      userId: id.user[u],
      organizationalUnitId: id.unit[d],
      positionId: id.position[p],
      type,
      isPrimary: type === 'OFFICIAL',
      startedAt,
      endedAt,
      managerAssignmentId: null,
    }),
  ),
  formTemplate: [],
  formTemplateRevision: [],
  formField: [],
  workflow: [],
  workflowStep: [],
  request: [],
  requestSubmission: [],
  workflowStepRun: [],
  approvalTask: [],
};
for (const [k, user, boss] of routes) {
  const formTemplateId = id.form[k],
    workflowId = id.workflow[k],
    requestId = id.request[k],
    assigneeAssignmentId = id.assignment[boss],
    formData = {
      template: {
        id: formTemplateId,
        version: 1,
        name: 'Đề nghị F03 ' + k,
        description: '',
        printConfig: null,
        fields: [
          {
            id: id.field[k],
            key: 'noi_dung',
            label: 'Nội dung',
            type: 'TEXT',
            isRequired: true,
            fullWidth: null,
            order: 1,
            options: [],
          },
        ],
      },
      values: { noi_dung: 'F03 hồ sơ ' + k },
      requesterSnapshot: {
        fullName: people[user],
        unitName: user === 'ownera' ? 'F03 A' : 'F03 B',
        positionName: 'F03 staff',
      },
    };
  fixtures.formTemplate.push({
    id: formTemplateId,
    code: 'F03_' + k,
    status: 'ACTIVE',
    version: 1,
    createdByAssignmentId: id.assignment.admin,
    targetOrganizationalUnitId: id.unit.C,
    createdAt: start,
    submittedAt: start,
  });
  fixtures.formTemplateRevision.push({
    formTemplateId,
    version: 1,
    name: 'Đề nghị F03 ' + k,
    createdAt: start,
  });
  fixtures.formField.push({
    id: id.field[k],
    formTemplateId,
    templateVersion: 1,
    key: 'noi_dung',
    label: 'Nội dung',
    type: 'TEXT',
    isRequired: true,
    sortOrder: 1,
  });
  fixtures.workflow.push({
    id: workflowId,
    formTemplateId,
    templateVersion: 1,
    status: 'ACTIVE',
    version: 1,
    createdAt: start,
  });
  fixtures.workflowStep.push({
    id: id.step[k],
    workflowId,
    stepIndex: 1,
    name: 'Duyệt F03 ' + k,
    mode: 'ALL',
    approverRules: [{ type: 'ASSIGNMENT', assignmentId: assigneeAssignmentId }],
  });
  fixtures.request.push({
    id: requestId,
    formTemplateId,
    templateVersion: 1,
    currentRound: 1,
    workflowId,
    requesterAssignmentId: id.assignment[user],
    formData,
    status: 'PENDING',
    createdAt: submittedAt,
    submittedAt,
  });
  fixtures.requestSubmission.push({
    requestId,
    round: 1,
    formData,
    submittedAt,
  });
  fixtures.workflowStepRun.push({
    id: id.run[k],
    requestId,
    round: 1,
    workflowId,
    workflowStepId: id.step[k],
    status: 'RUNNING',
    enteredAt: submittedAt,
  });
  fixtures.approvalTask.push({
    id: id.task[k],
    requestId,
    stepRunId: id.run[k],
    assigneeAssignmentId,
    assigneeUserId: id.user[boss],
    status: 'PENDING',
    createdAt: submittedAt,
  });
}
const bytes = Buffer.from('QA F03 - ho so Y - phong B\n');
const blob = {
  checksum: createHash('sha256').update(bytes).digest('hex'),
  sizeBytes: bytes.length,
  content: new Uint8Array(bytes),
};
fixtures.attachmentBlob = [blob];
fixtures.requestAttachment = [
  {
    id: id.file.F,
    requestId: id.request.Y,
    uploadedByAssignmentId: id.assignment.ownerb,
    fileName: 'f03-y.txt',
    mimeType: 'text/plain',
    sizeBytes: blob.sizeBytes,
    checksum: blob.checksum,
    createdAt: submittedAt,
    archivedAt: null,
  },
];
fixtures.submissionAttachment = [
  { requestId: id.request.Y, round: 1, attachmentId: id.file.F },
];
function caseData(code) {
  const row = require('./f03-cases.json').find((r) => r.id === code);
  if (!row || !id.assignment[row.actor])
    throw Error('Sai mã ca hoặc phân công ' + code);
  const refs = {};
  for (const [alias, path] of Object.entries(row.refs)) {
    const [group, key] = path.split('.');
    if (!id[group]?.[key]) throw Error(code + ' thiếu ' + path);
    refs[alias] = id[group][key];
  }
  return {
    ...row,
    refs,
    actorAssignmentId: id.assignment[row.actor],
    actorUserId: fixtures.employeeAssignment.find(
      (a) => a.id === id.assignment[row.actor],
    ).userId,
  };
}
module.exports = {
  id,
  people,
  fixtures,
  custom,
  grants,
  start,
  T,
  H,
  email,
  passwordKey,
  caseData,
};
