import assert from 'node:assert/strict';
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
console.log(
  '17 document checks passed: dates, numbers, legacy defaults, print metadata and actual approval timestamps.',
);
