'use client';

import { useState } from 'react';
import Link from 'next/link';
import { TbCircleCheck, TbArrowBackUp, TbPencil } from 'react-icons/tb';
import { Badge, ErrorBox } from '@/components/shared';
import { useAction } from '@/components/shared/use-action';
import { DocumentPreview } from '@/features/documents/components/document-preview';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import type { Template } from '../types';
import { Paper } from './paper';
import { TemplateHistory } from './template-history';
import './template-review.css';

export function TemplateReview({ template, onClose, onReviewed }: {
  template: Template;
  onClose: () => void;
  onReviewed: () => void;
}) {
  const action = useAction();
  const directory = useResource<{ positions: { id: string; name: string; status: string }[] }>('organization');
  const [approverType, setApproverType] = useState('DIRECT_MANAGER');
  const [positionId, setPositionId] = useState('');
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState('');
  const positions = directory.data?.positions.filter((position) => position.status === 'ACTIVE') ?? [];

  function decide(decision: 'APPROVE' | 'RETURN') {
    if (decision === 'RETURN' && !comment.trim()) {
      setCommentError('Nhập nội dung cần bổ sung để người thiết kế chỉnh sửa.');
      document.getElementById('template-review-comment')?.focus();
      return;
    }
    void action.run(async () => {
      await api('forms/' + template.id + '/review', 'POST', {
        decision, version: template.version, comment: comment.trim(),
        ...(decision === 'APPROVE' ? {
          approverType, targetPositionId: approverType === 'POSITION' ? positionId : null,
        } : {}),
      });
      onReviewed();
    }, decision === 'APPROVE' ? 'Đã thẩm định và lưu mẫu dùng chung.' : 'Đã trả mẫu để nhân viên bổ sung.');
  }

  return (
    <DocumentPreview
      title={'Thẩm định · ' + template.name}
      onClose={() => { if (!action.busy) onClose(); }}
      views={[
        { id: 'paper', label: 'Bản in A4', printable: true,
          content: <Paper name={template.name} code={template.code} fields={template.fields}
            values={{}} printConfig={template.print_config} /> },
        { id: 'history', label: 'Lịch sử', content: <TemplateHistory template={template} /> },
      ]}
      sidebar={
        <div className="template-review-panel">
          <div className="template-review-summary">
            <Badge status={template.status} />
            <h3>Thông tin thẩm định</h3>
            <dl>
              <div><dt>Mã biểu mẫu</dt><dd>{template.code}</dd></div>
              <div><dt>Phiên bản</dt><dd>{template.version}</dd></div>
              {template.creator_name && <div><dt>Người thiết kế</dt><dd>{template.creator_name}</dd></div>}
            </dl>
            {template.description && <p>{template.description}</p>}
            {template.can_edit && <Link className="button" href={'/forms/' + template.id}
              aria-disabled={action.busy} onClick={(event) => { if (action.busy) event.preventDefault(); }}>
              <TbPencil size={17} aria-hidden="true" /> Chỉnh sửa mẫu
            </Link>}
          </div>
          <fieldset className="template-review-fields" disabled={action.busy}>
            <legend>Thiết lập khi duyệt mẫu</legend>
            <label className="field-label" htmlFor="template-review-approver">
              Người duyệt yêu cầu
              <select id="template-review-approver" value={approverType}
                onChange={(event) => setApproverType(event.target.value)}>
                <option value="DIRECT_MANAGER">Quản lý trực tiếp</option>
                <option value="POSITION">Theo chức danh</option>
              </select>
            </label>
            <p className="template-review-hint">Áp dụng cho các yêu cầu tạo từ mẫu sau khi được duyệt.</p>
            {approverType === 'POSITION' && <>
              <label className="field-label" htmlFor="template-review-position">
                Chức danh <span className="required">*</span>
                <select id="template-review-position" value={positionId}
                  disabled={directory.loading || !!directory.error}
                  onChange={(event) => setPositionId(event.target.value)}>
                  <option value="">{directory.loading ? 'Đang tải chức danh…' : 'Chọn chức danh'}</option>
                  {positions.map((position) => <option key={position.id} value={position.id}>{position.name}</option>)}
                </select>
              </label>
              <ErrorBox message={directory.error} />
              {directory.error && <button type="button" className="button" onClick={directory.reload}>Tải lại chức danh</button>}
            </>}
            <label className="field-label" htmlFor="template-review-comment">
              Nhận xét thẩm định
              <textarea id="template-review-comment" rows={5} maxLength={500} value={comment}
                placeholder="Nội dung đã kiểm tra hoặc yêu cầu chỉnh sửa…"
                aria-invalid={!!commentError} aria-describedby={commentError ? 'template-review-comment-error' : undefined}
                onChange={(event) => { setComment(event.target.value); setCommentError(''); }} />
            </label>
            {commentError && <p className="field-error" id="template-review-comment-error" role="alert">{commentError}</p>}
          </fieldset>
        </div>
      }
      footer={<>
        <ErrorBox message={action.error} />
        <div className="template-review-footer">
          <button type="button" className="button" disabled={action.busy} onClick={onClose}>Đóng</button>
          <div className="document-preview-actions">
            <button type="button" className="button" disabled={action.busy} onClick={() => decide('RETURN')}>
              <TbArrowBackUp size={18} aria-hidden="true" /> Trả để bổ sung
            </button>
            <button type="button" className="button primary"
              disabled={action.busy || (approverType === 'POSITION' && (!positions.some((p) => p.id === positionId) || !!directory.error || directory.loading))}
              onClick={() => decide('APPROVE')}>
              <TbCircleCheck size={18} aria-hidden="true" /> {action.busy ? 'Đang xử lý…' : 'Duyệt và lưu mẫu'}
            </button>
          </div>
        </div>
      </>}
    />
  );
}
