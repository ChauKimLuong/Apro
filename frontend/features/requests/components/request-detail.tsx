'use client';
import { RequestEditor } from '@/features/requests/components/request-editor';
import { Paper } from '@/features/forms/components/paper';
import { Badge, Empty, ErrorBox, Loading, Modal, PageHeader } from '@/components/shared';
import { HelpPopover } from '@/components/shared/help-popover';
import { Comments } from './comments';
import { RequestDetailSections } from './request-detail-sections';
import { DocumentViewport } from '@/features/documents/components/document-viewport';
import './request-detail.css';

import { useAction } from '@/components/shared/use-action';

import { useSession } from '@/features/auth/hooks/use-session';

import { can } from '@/features/permissions/can';
import { useRequestAttachments } from './request-attachments';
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
import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { loadActiveTemplate } from '@/features/forms/catalog';
import { loadOwnRequest, loadTask } from '../api';
import { requestHref, requestListHref, type RequestSource } from '../request-navigation';

export function RequestDetail({ id, source = 'requests' }: { id: string; source?: RequestSource }) {
  const { actor, confirm } = useSession();
  const load = useCallback((key: string, signal: AbortSignal) =>
    (source === 'inbox' ? loadTask : loadOwnRequest)(key, actor, signal), [actor, source]);
  const resource = useResource<RequestItem>(id, load),
    attachments = useRequestAttachments(),
    action = useAction(),
    router = useRouter(),
    searchParams = useSearchParams();
  const [editing, setEditing] = useState(false),
    [decision, setDecision] = useState<'APPROVED' | 'REJECTED' | 'RETURNED' | null>(null),
    [comment, setComment] = useState('');
  const pending = source === 'requests' && resource.data?.status === 'PENDING' && !editing;
  const { reload } = resource;
  const refreshPending = useEffectEvent((changed: boolean) => {
    if (!action.busy && (changed || (!resource.loading && !document.hidden))) reload();
  });
  useEffect(() => {
    if (!pending) return;
    const onChange = (event: Event) => {
      if ((event as CustomEvent<Set<string>>).detail.has(id)) refreshPending(true);
    };
    // Intermediate approvals may advance a step without notifying the sender.
    const check = () => refreshPending(false);
    const timer = window.setInterval(check, 30_000);
    window.addEventListener('apro:requests-changed', onChange);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('apro:requests-changed', onChange);
      document.removeEventListener('visibilitychange', check);
    };
  }, [pending, id]);
  const returnTo = searchParams.get('returnTo');
  const backHref = requestListHref(source, returnTo);
  if (resource.initialLoading) return <Loading />;
  const request = resource.data;
  if (resource.error || !request || request.id !== id)
    return (
      <>
        <ErrorBox message={resource.error || 'Không tìm thấy hồ sơ yêu cầu.'} />
        <button type="button" className="button" onClick={resource.reload}>
          Thử lại
        </button>
        <Link href={backHref} className="button">
          Về danh sách
        </Link>
      </>
    );
  const r = request;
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
      if (!r.form_template_id) throw new Error('Không tìm thấy mẫu của đơn.');
      const form = await loadActiveTemplate(r.form_template_id);
      sessionStorage.setItem(
        'flowpilot:copy:' + actor.assignmentId,
        JSON.stringify({
          templateId: form.id,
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
        {!r.blocked && <span className="detail-top-status"><Badge status={r.status}/></span>}
        <PageHeader
          eyebrow={r.request_code ? undefined : 'BẢN NHÁP'}
          title={r.form_name}
          description={
            'Người tạo: ' +
            r.requester_name +
            ' · ' +
            fmtDate(r.created_at, true) +
            ' · Phiên bản biểu mẫu ' +
            r.template_snapshot.version
          }
          actions={
            <>
              <HelpPopover label="Cách xem và xử lý yêu cầu">
                Xem tài liệu trước khi xử lý. Bạn có thể xem tiến trình duyệt, các lần gửi,
                tệp đính kèm và lịch sử xử lý. Hệ thống lưu nhận xét cùng quyết định của bạn.
              </HelpPopover>
              <Link className="button" href={requestHref(id, source, { returnTo, print: true })}>
                <Printer size={18} aria-hidden="true" />
                In / Lưu PDF
              </Link>
              {own && r.canEdit && (
                <button className="button primary" disabled={busy} onClick={() => setEditing(true)}>
                  {r.status === 'RETURNED' ? 'Bổ sung và gửi lại' : 'Tiếp tục soạn'}{' '}
                  <ArrowRight size={18} />
                </button>
              )}
              {own && can(actor,'REQUEST_CREATE') && ['APPROVED','REJECTED','CANCELLED','PENDING'].includes(r.status) && (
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
        {r.blocked && (
          <div className="decision-note returned" role="status">
            <b>Tạm dừng xử lý</b>
            <p>{r.instance?.blocked_reason || 'Đơn chưa có bước xử lý.'} Hãy liên hệ quản trị viên kiểm tra phân công và quyền duyệt trước khi thử lại.</p>
{own && r.canRetryApproval && can(actor, 'REQUEST_SUBMIT') && (
              <button type="button" className="button" disabled={action.busy}
                onClick={() => action.run(async () => {
                  await api('requests/' + id + '/retry-approval', 'POST');
                  resource.reload();
                }, 'Đã giao nhiệm vụ duyệt.')}>
                Thử tìm lại người duyệt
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
              ) : r.taskId && r.tasks.length ? (
                <div className="panel panel-pad"><h2>Bước của bạn · Vòng {r.submissionRound} · Bước {r.tasks[0].step_index}</h2>
                  <p>{r.tasks[0].step_name} · {r.approver_name}</p>
                  {r.tasks[0].delegatedBy && <p>Theo ủy quyền của {r.tasks[0].delegatedBy}</p>}
                  <Badge status={r.tasks[0].status}/>
                  <p className="helper">Hiển thị nhiệm vụ được giao cho bạn trong vòng này.</p>
                </div>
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
              label: r.attachments?.length ? 'Tệp đính kèm ('+r.attachments.length+')' : 'Không có tệp',
              content: attachments.render(r, resource.reload),
            },
            {
              id: 'activity',
              label: 'Lịch sử',
              content: (
                <section className="panel panel-pad request-detail-history">
                  <h2>Lịch sử hoạt động</h2>
                  {r.submitted_at && can(actor,'AUDIT_LOG_VIEW') && <Link className="text-link" href={'/audit?requestId='+(r.requestId ?? r.id)}>Xem nhật ký đầy đủ</Link>}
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

            </div>
            {reviewer && r.status === 'PENDING' && (
              <div className="request-detail-decisions">
                <h3>Bước của bạn</h3>
                <p className="helper">Người gửi · {r.requester_name}</p>
                {task.delegatedBy && <p className="info-banner">Bạn đang xử lý thay {task.delegatedBy}. Quyết định sẽ được ghi nhận dưới tên bạn.</p>}
                <p className="helper">
                  {task.step_name}
                  {task.due_at ? ` · Hạn: ${fmtDate(task.due_at, true)}` : ''}
                </p>
                {r.canApprove && (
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
                {r.canRequestRevision && <button type="button" className="button full-button" disabled={busy}
                  onClick={()=>openDecision('RETURNED')}>Trả để bổ sung</button>}
                {r.canReject && (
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
            {r.computedLeaveDays !== undefined && <p>{r.computedLeaveDays} ngày làm việc</p>}
            <div className="definition-list">
              <div>
                <span>Người gửi</span>
                <b>{r.requester_name}</b>
              </div>
              <div>
                <span>Đơn vị</span>
                <b>{r.unit_name}</b>
              </div>
              {!r.blocked && <div>
                <span>{r.status === 'PENDING' ? 'Đang chờ duyệt' : 'Người duyệt'}</span>
                <b>{r.approver_name || (r.status === 'DRAFT' ? 'Phân công khi gửi' : '—')}</b>
              </div>}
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
            {r.request_code && (
              <details className="subtext">
                <summary>Thông tin tra cứu</summary>
                Mã yêu cầu · {r.request_code}
              </details>
            )}
            {r.decision_comment && (
              <div className={'decision-note ' + r.status.toLowerCase()}>
                <b>{r.status==='RETURNED' ? 'Nội dung cần bổ sung' : 'Nhận xét của người duyệt'}</b>
                <p>{r.decision_comment}</p>
              </div>
            )}
            {own && r.status === 'PENDING' && !reviewer && !r.blocked && (
              <p className="request-detail-notice">
                Xem mục “Tiến trình duyệt” để biết ai đang xử lý yêu cầu.
              </p>
            )}
            {own &&
              r.canCancel && (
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
                        await api('requests/' + id + '/cancel', 'PATCH', { expectedStatus: r.status });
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
      {r.submitted_at && (own || reviewer) && (
        <div className="no-print">
          <Comments key={r.requestId ?? r.id} id={r.requestId ?? r.id} />
        </div>
      )}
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
            <strong style={{overflowWrap:'anywhere'}}>{r.form_name}</strong>
            <br />
            {r.requester_name} · {fmtDate(r.created_at, true)}
            <br />
            {task?.step_name}
          </p>
          {r.request_code && <details className="subtext"><summary>Thông tin tra cứu</summary>{r.request_code}</details>}
          <p className="modal-description">
            {decision === 'RETURNED'
              ? 'Người gửi sẽ bổ sung rồi gửi lại từ bước đầu. Lịch sử và phiên bản quy trình được giữ.'
              : 'Quyết định và nhận xét của bạn sẽ được lưu vào lịch sử yêu cầu.'}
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
                    const operation = decision === 'APPROVED' ? 'approve' : decision === 'RETURNED' ? 'request-revision' : 'reject';
                    const body = decision === 'APPROVED'
                      ? (comment.trim() ? { feedback: comment.trim() } : {})
                      : { reason: comment.trim() };
                    await api('approval-tasks/' + encodeURIComponent(task.id) + '/' + operation, 'POST', body);
                    resource.setData(await loadTask(id, actor));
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
            <label className="field-label">Gợi ý phản hồi
            <select disabled={busy} value="" onChange={e=>{if(e.target.value)setComment(old=>[old,e.target.value].filter(Boolean).join(' '))}}>
            <option value="">Thêm câu có sẵn…</option>
            {(decision==='APPROVED'?['Đã đối chiếu thông tin và đồng ý.','Đồng ý theo đề xuất.']:['Vui lòng bổ sung chứng từ liên quan.','Thông tin chưa khớp với tài liệu đính kèm.','Nội dung chưa phù hợp với quy định hiện hành.']).map(t=><option key={t}>{t}</option>)}</select></label>
            <label className="field-label">
              {decision === 'APPROVED' ? 'Ý kiến gửi người tạo đơn (không bắt buộc)' : 'Lý do *'}
              <textarea
                autoFocus
                disabled={busy}
                required={decision !== 'APPROVED'}
                onInvalid={e => e.currentTarget.setCustomValidity('Vui lòng nhập lý do.')}
                onInput={e => e.currentTarget.setCustomValidity('')}
                maxLength={1000}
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
