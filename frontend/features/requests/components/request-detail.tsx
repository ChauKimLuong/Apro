'use client';
import { RequestEditor } from '@/features/requests/components/request-editor';
import { Paper } from '@/features/forms/components/paper';
import { Badge, Empty, ErrorBox, Loading, Modal, PageHeader } from '@/components/shared';
import { HelpPopover } from '@/components/shared/help-popover';
import { RequestDetailSections } from './request-detail-sections';
import { DocumentViewport } from '@/features/documents/components/document-viewport';
import './request-detail.css';

import { useAction } from '@/components/shared/use-action';

import { useSession } from '@/features/auth/hooks/use-session';
import { Template } from '@/features/forms/types';
import { can } from '@/features/permissions/can';
import { RequestCollaboration } from '@/features/requests/components/request-collaboration';
import {
  SubmissionHistory,
  WorkflowProgress,
} from '@/features/requests/components/workflow-progress';
import { RequestItem } from '@/features/requests/types';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { fmtDate } from '@/lib/format';
import { eventLabels } from '@/lib/format/labels';

import {
  TbArrowLeft as ArrowLeft,
  TbArrowRight as ArrowRight,
  TbCircleCheck as CheckCircle,
  TbCopy as Copy,
  TbFileDescription as FileText,
  TbPrinter as Printer,
  TbCircleX as XCircle,
} from 'react-icons/tb';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useRequestDecision } from '../hooks/use-request-decision';
import { requestHref, requestListHref, type RequestSource } from '../request-navigation';

export function RequestDetail({ id, source = 'requests' }: { id: string; source?: RequestSource }) {
  const decide = useRequestDecision(id);
  const resource = useResource<RequestItem>('requests/' + id),
    { actor, confirm } = useSession(),
    action = useAction(),
    router = useRouter(),
    searchParams = useSearchParams();
  const [editing, setEditing] = useState(false),
    [decision, setDecision] = useState<'APPROVED' | 'REJECTED' | 'RETURNED' | null>(null),
    [comment, setComment] = useState('');
  const returnTo = searchParams.get('returnTo');
  const backHref = requestListHref(source, returnTo);
  if ((resource.loading && !resource.data) || (resource.data?.id !== id && !resource.error))
    return <Loading />;
  if (resource.error)
    return (
      <>
        <ErrorBox message={resource.error} />
        <button type="button" className="button" onClick={resource.reload}>
          Thử lại
        </button>
        <Link href={backHref} className="button">
          Về danh sách
        </Link>
      </>
    );
  const r = resource.data!;
  const task = r.tasks?.find(
    (t) => t.status === 'PENDING' && t.assignee_assignment_id === actor.assignmentId,
  );
  const own = r.requester_assignment_id === actor.assignmentId,
    reviewer = !!task;
  const busy = action.busy || resource.loading;
  function openDecision(value: 'APPROVED' | 'REJECTED' | 'RETURNED') {
    setComment('');
    action.setError('');
    setDecision(value);
  }
  if (editing)
    return (
      <RequestEditor
        draft={r}
        onSaved={() => {
          setEditing(false);
          resource.reload();
        }}
      />
    );
  async function copy() {
    if (!can(actor, 'REQUEST_CREATE')) return;
    await action.run(async () => {
      const forms = await api<Template[]>('forms');
      const form = forms.find(
        (f) =>
          f.workflow_id === r.workflow_id &&
          f.status === 'ACTIVE' &&
          f.workflow_status === 'ACTIVE',
      );
      if (!form) throw new Error('Biểu mẫu đã ngừng hoạt động. Vui lòng chọn mẫu mới từ thư viện.');
      sessionStorage.setItem(
        'flowpilot:copy:' + actor.assignmentId,
        JSON.stringify({
          workflowId: r.workflow_id,
          formData: Object.fromEntries(
            form.fields
              .filter(
                (f) =>
                  f.type !== 'SECTION' &&
                  r.fields.some((old) => old.key === f.key && old.type === f.type) &&
                  (f.type !== 'SELECT' ||
                    f.options.some((option) => option === r.form_data[f.key])) &&
                  r.form_data[f.key] !== undefined,
              )
              .map((f) => [f.key, r.form_data[f.key]]),
          ),
        }),
      );
      router.push('/requests/new?template=' + form.id);
    });
  }
  return (
    <section className="request-detail" aria-busy={resource.loading}>
      <div className="request-detail-header cloud-surface no-print">
        <Link href={backHref} className="back-link">
          <ArrowLeft size={18} aria-hidden="true" />
          {source === 'inbox' ? 'Về hộp phê duyệt' : 'Về yêu cầu của tôi'}
        </Link>
        <PageHeader
          eyebrow={r.request_code || 'BẢN NHÁP · CHƯA CẤP MÃ'}
          title={r.form_name}
          description={
            'Tạo bởi ' +
            r.requester_name +
            ' · ' +
            fmtDate(r.created_at, true) +
            ' · Mẫu phiên bản ' +
            r.template_snapshot.version
          }
          actions={
            <>
              <HelpPopover label="Cách xem và xử lý yêu cầu">
                Xem tài liệu trước khi xử lý. Các tab bên dưới chứa tiến trình, dữ liệu từng lần
                gửi, tài liệu đính kèm và lịch sử. Quyết định của bạn được lưu cùng nhận xét trên hồ
                sơ.
              </HelpPopover>
              <Link className="button" href={requestHref(id, source, { returnTo, print: true })}>
                <Printer size={18} aria-hidden="true" />
                In / Lưu PDF
              </Link>
              {own && ['DRAFT', 'RETURNED'].includes(r.status) && (
                <button className="button primary" disabled={busy} onClick={() => setEditing(true)}>
                  {r.status === 'RETURNED' ? 'Bổ sung và gửi lại' : 'Tiếp tục soạn'}{' '}
                  <ArrowRight size={18} />
                </button>
              )}
              {own && r.status === 'REJECTED' && (
                <button className="button primary" disabled={action.busy} onClick={copy}>
                  <Copy size={18} />
                  Tạo đơn mới từ đơn này
                </button>
              )}
            </>
          }
        />
        <ErrorBox message={decision ? undefined : action.error} />
        {action.error && !decision && (
          <button className="button" onClick={resource.reload}>
            Tải lại hồ sơ và nhiệm vụ
          </button>
        )}
        {r.instance?.status === 'BLOCKED' && (
          <div className="decision-note returned">
            <b>Quy trình cần kiểm tra</b>
            <p>{r.instance.blocked_reason}</p>
            {can(actor, 'WORKFLOW_OPERATE') && (
              <button
                className="button"
                disabled={action.busy}
                onClick={() =>
                  action.run(async () => {
                    await api('requests/' + id + '/retry', 'POST');
                    resource.reload();
                  }, 'Đã thử lại bước xử lý.')
                }
              >
                Thử lại sau khi khắc phục
              </button>
            )}
          </div>
        )}
      </div>
      <div className="request-detail-layout">
        <RequestDetailSections
          key={r.id}
          sections={[
            {
              id: 'document',
              label: 'Nội dung yêu cầu',
              printable: true,
              content: (
                <div className="document-canvas request-detail-canvas cloud-surface">
                  <div className="document-toolbar no-print">
                    <span>
                      <FileText size={17} />
                      Bản xem trước tài liệu
                    </span>
                    <span>A4 · 210 × 297 mm</span>
                  </div>
                  <DocumentViewport>
                    <Paper
                      name={r.form_name}
                      code={r.form_code}
                      fields={r.fields}
                      values={r.form_data}
                      request={r}
                    />
                  </DocumentViewport>
                </div>
              ),
            },
            {
              id: 'progress',
              label: 'Tiến trình duyệt',
              content: r.instance ? (
                <WorkflowProgress request={r} />
              ) : (
                <div className="panel">
                  <Empty
                    title="Yêu cầu chưa được gửi"
                    description="Tiến trình phê duyệt sẽ xuất hiện sau khi gửi yêu cầu."
                  />
                </div>
              ),
            },
            {
              id: 'submissions',
              label: 'Các lần gửi',
              content: r.submissions?.length ? (
                <SubmissionHistory request={r} />
              ) : (
                <div className="panel">
                  <Empty
                    title="Chưa có lần gửi nào"
                    description="Dữ liệu từng lần gửi sẽ được lưu tại đây để đối chiếu."
                  />
                </div>
              ),
            },
            {
              id: 'collaboration',
              label: 'Tài liệu & trao đổi',
              content: <RequestCollaboration request={r} onChanged={resource.reload} />,
            },
            {
              id: 'activity',
              label: 'Lịch sử',
              content: (
                <section className="panel panel-pad request-detail-history">
                  <h2>Lịch sử hoạt động</h2>
                  {r.logs.length ? (
                    <ol className="timeline">
                      {r.logs.map((log) => (
                        <li key={log.id}>
                          <span className="timeline-dot" />
                          <b>{eventLabels[log.event_type] || log.event_type}</b>
                          <p>{log.actor_name}</p>
                          <time>{fmtDate(log.occurred_at, true)}</time>
                          {log.details?.comment && <blockquote>{log.details.comment}</blockquote>}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <Empty
                      title="Chưa có hoạt động"
                      description="Các thay đổi trên yêu cầu sẽ xuất hiện tại đây."
                    />
                  )}
                </section>
              ),
            },
          ]}
        />
        <aside className="request-detail-aside no-print">
          <section className="panel panel-pad request-detail-summary cloud-surface">
            <div className="request-detail-status">
              <h2>Thông tin yêu cầu</h2>
              <Badge status={r.status} />
            </div>
            {reviewer && r.status === 'PENDING' && (
              <div className="request-detail-decisions">
                <h3>Xử lý yêu cầu</h3>
                <p className="helper">
                  {task.step_name}
                  {task.due_at ? ` · Hạn: ${fmtDate(task.due_at, true)}` : ''}
                </p>
                {can(actor, 'REQUEST_APPROVE') && (
                  <button
                    className="button primary full-button"
                    type="button"
                    disabled={busy}
                    onClick={() => openDecision('APPROVED')}
                  >
                    <CheckCircle size={19} aria-hidden="true" />
                    Phê duyệt bước này
                  </button>
                )}
                {can(actor, 'REQUEST_RETURN') && (
                  <button
                    type="button"
                    className="button full-button"
                    disabled={busy}
                    onClick={() => openDecision('RETURNED')}
                  >
                    Trả để bổ sung
                  </button>
                )}
                {can(actor, 'REQUEST_REJECT') && (
                  <button
                    className="button danger-outline full-button"
                    type="button"
                    disabled={busy}
                    onClick={() => openDecision('REJECTED')}
                  >
                    <XCircle size={19} aria-hidden="true" />
                    Từ chối bước này
                  </button>
                )}
              </div>
            )}
            <div className="definition-list">
              <div>
                <span>Người gửi</span>
                <b>{r.requester_name}</b>
              </div>
              <div>
                <span>Đơn vị</span>
                <b>{r.unit_name}</b>
              </div>
              <div>
                <span>{r.status === 'PENDING' ? 'Đang chờ duyệt' : 'Người duyệt'}</span>
                <b>{r.approver_name || (r.status === 'DRAFT' ? 'Phân công khi gửi' : '—')}</b>
              </div>
              <div>
                <span>Ngày gửi</span>
                <b>{fmtDate(r.submitted_at, true)}</b>
              </div>
              {r.decided_at && (
                <div>
                  <span>Ngày quyết định</span>
                  <b>{fmtDate(r.decided_at, true)}</b>
                </div>
              )}
            </div>
            {r.decision_comment && (
              <div className={'decision-note ' + r.status.toLowerCase()}>
                <b>Nhận xét của người duyệt</b>
                <p>{r.decision_comment}</p>
              </div>
            )}
            {own && r.status === 'PENDING' && !reviewer && (
              <p className="request-detail-notice">
                Yêu cầu đã được gửi. Bạn có thể theo dõi người xử lý trong tab Tiến trình duyệt.
              </p>
            )}
            {own &&
              ['DRAFT', 'PENDING', 'RETURNED'].includes(r.status) &&
              can(actor, 'REQUEST_CANCEL') && (
                <button
                  className="button danger-outline full-button"
                  disabled={action.busy}
                  onClick={async () => {
                    if (
                      await confirm(
                        'Hủy yêu cầu này?',
                        'Yêu cầu sẽ chuyển sang Đã hủy và không thể gửi lại. Hồ sơ vẫn được lưu trong lịch sử.',
                      )
                    )
                      action.run(async () => {
                        await api('requests/' + id + '/cancel', 'POST');
                        resource.reload();
                      }, 'Đã hủy yêu cầu.');
                  }}
                >
                  Hủy yêu cầu
                </button>
              )}
            {r.status === 'REJECTED' && own && (
              <p className="helper">
                Đơn này được giữ nguyên. Bạn có thể tạo đơn mới từ nội dung cũ để bổ sung và gửi
                lại.
              </p>
            )}
          </section>
        </aside>
      </div>
      {decision && (
        <Modal
          title={
            decision === 'APPROVED'
              ? 'Phê duyệt bước này'
              : decision === 'RETURNED'
                ? 'Trả đơn để bổ sung'
                : 'Từ chối bước này'
          }
          onClose={() => {
            if (!action.busy) setDecision(null);
          }}
        >
          <p className="modal-description">
            {r.request_code} · {r.requester_name}
            <br />
            {decision === 'RETURNED'
              ? 'Người gửi sẽ bổ sung rồi gửi lại từ bước đầu. Lịch sử và phiên bản quy trình được giữ.'
              : `Bước xử lý: ${task?.step_name || ''}. Quyết định và nhận xét của bạn sẽ được lưu vào lịch sử yêu cầu.`}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              if (decision !== 'APPROVED' && !comment.trim()) {
                action.setError('Vui lòng nhập nhận xét trước khi xác nhận.');
                return;
              }
              if (
                await action.run(
                  async () => {
                    if (!task) return;
                    const updated = await decide({
                      decision,
                      comment: comment.trim(),
                      taskId: task.id,
                      expectedRevision: r.revision,
                    });
                    resource.setData(updated);
                    window.dispatchEvent(new Event('flowpilot:notifications-changed'));
                  },
                  decision === 'APPROVED'
                    ? 'Đã phê duyệt bước này.'
                    : decision === 'RETURNED'
                      ? 'Đã trả đơn để bổ sung.'
                      : 'Đã từ chối bước này.',
                )
              ) {
                setDecision(null);
                setComment('');
              }
            }}
          >
            <label className="field-label">
              Nhận xét {decision !== 'APPROVED' ? '*' : '(không bắt buộc)'}
              <textarea
                autoFocus
                disabled={busy}
                required={decision !== 'APPROVED'}
                maxLength={2000}
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  decision === 'REJECTED' ? 'Nêu rõ lý do từ chối…' : 'Ý kiến dành cho người gửi…'
                }
              />
            </label>
            <ErrorBox message={action.error} />
            <div className="modal-actions">
              <button
                type="button"
                className="button"
                disabled={action.busy}
                onClick={() => setDecision(null)}
              >
                Quay lại
              </button>
              <button
                className={'button ' + (decision === 'REJECTED' ? 'danger' : 'primary')}
                disabled={action.busy}
              >
                {action.busy
                  ? 'Đang xử lý…'
                  : 'Xác nhận ' +
                    (decision === 'APPROVED'
                      ? 'phê duyệt'
                      : decision === 'RETURNED'
                        ? 'trả bổ sung'
                        : 'từ chối')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
