import assert from 'node:assert/strict';
import { withRequesterDetails, withoutRepeatedRequesterFields } from '../features/requests/requester-fields.ts';
import { formatDocumentValue, resolvePrintConfig } from '../features/documents/types.ts';
import {
  requestDocumentContext,
  requestApprovalRecords,
} from '../features/documents/request-document.ts';

assert.equal(formatDocumentValue('DATE', '2026-11-30'), '30/11/2026');
assert.equal(formatDocumentValue('NUMBER', 0), '0');
assert.equal(formatDocumentValue('NUMBER', 12345.5), '12.345,5');
assert.equal(formatDocumentValue('CHECKBOX', false), '☐ Không');
assert.equal(formatDocumentValue('TEXT', null), '');
assert.equal(formatDocumentValue('TEXT', { injected: true }), '');
assert.equal(resolvePrintConfig({}).layout, 'business');
assert.equal(resolvePrintConfig({}).decoration, 'none');
assert.equal(resolvePrintConfig({}).economy, false);
assert.equal(resolvePrintConfig({}).density, 'standard');
assert.equal(resolvePrintConfig({ decoration: 'frame', economy: true }).decoration, 'frame');
assert.equal(resolvePrintConfig({ decoration: 'frame', economy: true }).economy, true);
assert.equal(requestDocumentContext({status:'PENDING',blocked:true,template_snapshot:{version:1}}).status,'BLOCKED');
const context = requestDocumentContext({
  request_code: 'YC-1',
  status: 'APPROVED',
  created_at: '2026-11-30',
  template_snapshot: { version: 2 },
  requester_name: 'Tên hiện tại',
  submissions: [
    { round: 2, requester_snapshot: { name: 'Tên lúc gửi', unit: 'Kho cũ', position: 'Thủ kho' } },
    { round: 1, requester_snapshot: { name: 'Tên vòng 1' } },
  ],
});
assert.deepEqual(context, {
  code: 'YC-1',
  status: 'APPROVED',
  date: '2026-11-30',
  templateVersion: 2,
});
const approvals = requestApprovalRecords({
  instance: { current_round: 2 },
  tasks: [
    { id: 'old', round: 1, status: 'APPROVED', decided_at: '2026-11-20T03:00:00Z' },
    { id: 'pending', round: 2, status: 'PENDING' },
    {
      id: 'current',
      round: 2,
      status: 'APPROVED',
      assignee_snapshot: { name: 'Quản lý' },
      step_name: 'Kiểm tra',
      decided_at: '2026-11-30T03:30:00Z',
    },
  ],
});
assert.equal(approvals.length, 1);
assert.equal(approvals[0].name, 'Quản lý');
assert.equal(approvals[0].occurredAt, '2026-11-30T03:30:00Z');
assert.equal(
  requestApprovalRecords({ tasks: [{ id: 'missing-time', round: 1, status: 'APPROVED' }] })[0]
    .occurredAt,
  null,
);
const profile = { fullName: 'Hà', employeeCode: 'QA01', unitName: 'Nhân sự', positionName: 'Chuyên viên' };
const legacy = ['Họ và tên nhân viên', 'Mã nhân viên', 'Bộ phận / Phòng ban', 'Chức vụ hiện tại',
  'Chức danh đề xuất', 'Họ và tên người nhận bàn giao', 'Phòng ban tiếp nhận']
  .map((label, i) => ({ key: 'field_' + i, label, type: 'TEXT' }));
const values = withRequesterDetails(legacy, {}, profile);
assert.deepEqual(values, {
  field_0: 'Hà', field_1: 'QA01', field_2: 'Nhân sự', field_3: 'Chuyên viên',
});
assert.deepEqual(withoutRepeatedRequesterFields(legacy, values, profile), legacy.slice(4));
assert.deepEqual(withoutRepeatedRequesterFields(legacy, values, undefined), legacy);
const historical = { ...values, field_2: 'Công nghệ' };
assert.deepEqual(withoutRepeatedRequesterFields(legacy, historical, profile), [legacy[2], ...legacy.slice(4)]);
const missingCode = { ...profile, employeeCode: undefined };
assert.deepEqual(withoutRepeatedRequesterFields(legacy, values, missingCode), [legacy[1], ...legacy.slice(4)]);
console.log('Document checks passed, including requester details and legacy fields.');
