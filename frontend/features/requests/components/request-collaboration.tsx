'use client';
import { Empty, ErrorBox, Loading } from '@/components/shared';
import { useAction } from '@/components/shared/use-action';
import { useSession } from '@/features/auth/hooks/use-session';
import { can } from '@/features/permissions/can';
import { RequestItem } from '@/features/requests/types';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { fmtDate } from '@/lib/format';
import {
  TbArrowsLeftRight as ArrowsLeftRight,
  TbMessages as ChatsCircle,
  TbPaperclip as Paperclip,
} from 'react-icons/tb';
import { useState } from 'react';

export function RequestCollaboration({
  request: r,
  onChanged,
  allowTransfer = true,
}: {
  request: RequestItem;
  onChanged: () => void;
  allowTransfer?: boolean;
}) {
  const { actor, confirm } = useSession(),
    action = useAction(),
    content = useResource<any>('requests/' + r.id + '/collaboration');
  const own = r.requester_assignment_id === actor.assignmentId,
    editable =
      own && ['DRAFT', 'RETURNED'].includes(r.status) && can(actor, 'REQUEST_ATTACH', actor.unitId);
  const pending = r.tasks.filter(
    (t) =>
      t.status === 'PENDING' &&
      (t.assignee_assignment_id === actor.assignmentId || can(actor, 'TASK_TRANSFER', r.unit_id)),
  );
  const transferable =
    allowTransfer &&
    r.status === 'PENDING' &&
    pending.length > 0 &&
    (can(actor, 'TASK_DELEGATE', actor.unitId) || can(actor, 'TASK_TRANSFER', r.unit_id));
  const people = useResource<any[]>(
    transferable ? 'requests/' + r.id + '/transfer-candidates' : null,
  );
  const [comment, setComment] = useState(''),
    [replaces, setReplaces] = useState(''),
    [taskId, setTaskId] = useState(''),
    [target, setTarget] = useState(''),
    [reason, setReason] = useState('');
  function reload() {
    content.reload();
    onChanged();
  }
  async function upload(file: File) {
    if (file.size > 2097152) throw new Error('Tài liệu tối đa 2 MiB.');
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(new Error('Không đọc được tài liệu.'));
      reader.readAsDataURL(file);
    });
    const ext = file.name.split('.').at(-1)?.toLowerCase() || '',
      mime: Record<string, string> = {
        pdf: 'application/pdf',
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        txt: 'text/plain',
        csv: 'text/csv',
      };
    await api('requests/' + r.id + '/attachments', 'POST', {
      filename: file.name,
      mimeType: mime[ext],
      contentBase64: base64,
      replacesAttachmentId: replaces || undefined,
      expectedRevision: r.revision,
    });
    reload();
  }
  const attachments = content.data?.attachments || [];
  return (
    <div className="operations-grid operations-columns no-print">
      <section className="panel panel-pad">
        <h2>
          <Paperclip size={21} /> Tài liệu hồ sơ
        </h2>
        <ErrorBox message={action.error || content.error} />
        <p className="helper">
          PDF, PNG, JPEG, TXT, CSV · tối đa 2 MiB/tệp, 20 MiB/hồ sơ. Phiên bản đã gửi được giữ theo
          từng vòng.
        </p>
        {editable && (
          <>
            <label className="field-label">
              Tài liệu muốn bổ sung
              <select value={replaces} onChange={(e) => setReplaces(e.target.value)}>
                <option value="">Tài liệu mới</option>
                {attachments
                  .filter(
                    (at: any) =>
                      !at.archived_at &&
                      !attachments.some(
                        (newer: any) =>
                          newer.document_id === at.document_id && newer.version > at.version,
                      ),
                  )
                  .map((at: any) => (
                    <option key={at.id} value={at.id}>
                      Phiên bản mới của {at.filename}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field-label">
              Chọn tệp
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.txt,.csv"
                disabled={action.busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void action.run(() => upload(file), 'Đã lưu tài liệu.');
                }}
              />
            </label>
          </>
        )}
        {!editable && (
          <p className="helper">Chỉ người gửi thêm tài liệu khi đơn là nháp hoặc cần bổ sung.</p>
        )}
        {content.loading ? (
          <Loading />
        ) : (
          attachments.map((at: any) => (
            <article className="operations-item" key={at.id}>
              <a href={'/api/requests/' + r.id + '/attachments/' + at.id}>
                {at.filename} · v{at.version}
              </a>
              <small>
                {(at.byte_size / 1024).toFixed(1)} KiB · {at.uploader_name} ·{' '}
                {fmtDate(at.created_at, true)}
              </small>
              <span className="helper">
                {at.rounds.length ? 'Đã gửi ở vòng ' + at.rounds.join(', ') : 'Chưa gửi'}{' '}
                {at.archived_at ? '· Đã gỡ khỏi lần gửi tiếp theo' : ''}
              </span>
              {editable && !at.archived_at && (
                <button
                  className="button"
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      if (
                        await confirm(
                          'Gỡ tài liệu khỏi lần gửi tiếp theo?',
                          'Nội dung và lịch sử vòng trước vẫn được giữ.',
                        )
                      ) {
                        await api(
                          'requests/' + r.id + '/attachments/' + at.id + '/archive',
                          'POST',
                          { expectedRevision: r.revision },
                        );
                        reload();
                      }
                    })
                  }
                >
                  Gỡ
                </button>
              )}
            </article>
          ))
        )}
        {!content.loading && !attachments.length && <Empty title="Chưa có tài liệu" />}
      </section>
      <section className="panel panel-pad">
        <h2>
          <ChatsCircle size={21} /> Trao đổi trên hồ sơ
        </h2>
        <p className="helper">
          Trao đổi bổ sung thông tin; quyết định duyệt vẫn thực hiện qua nhiệm vụ riêng.
        </p>
        {content.data?.comments.map((cm: any) => (
          <article key={cm.id} className="operations-item">
            <b>{cm.actor_name}</b>
            <time>{fmtDate(cm.created_at, true)}</time>
            <p className="operations-comment">{cm.body}</p>
          </article>
        ))}
        {can(actor, 'REQUEST_COMMENT', actor.unitId) && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(async () => {
                await api('requests/' + r.id + '/comments', 'POST', { body: comment });
                setComment('');
                content.reload();
                onChanged();
              }, 'Đã gửi trao đổi.');
            }}
          >
            <label className="field-label">
              Nội dung
              <textarea
                required
                maxLength={2000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </label>
            <button className="button primary" disabled={action.busy}>
              Gửi trao đổi
            </button>
          </form>
        )}
      </section>
      {(transferable || content.data?.transfers.length > 0) && (
        <section className="panel panel-pad span-2">
          <h2>
            <ArrowsLeftRight size={21} /> Chuyển giao & lịch sử
          </h2>
          <ErrorBox message={people.error} />
          {transferable && (
            <form
              className="operations-grid"
              onSubmit={(e) => {
                e.preventDefault();
                void action.run(async () => {
                  if (
                    await confirm(
                      'Chuyển nhiệm vụ này?',
                      'Người nhận tiếp tục xử lý với thời hạn ban đầu.',
                    )
                  ) {
                    await api('requests/' + r.id + '/transfer', 'POST', {
                      taskId: taskId || pending[0].id,
                      targetAssignmentId: target,
                      reason,
                      expectedRevision: r.revision,
                    });
                    setReason('');
                    reload();
                  }
                });
              }}
            >
              <label className="field-label">
                Nhiệm vụ
                <select
                  value={taskId || pending[0]?.id}
                  onChange={(e) => setTaskId(e.target.value)}
                >
                  {pending.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.step_name} · {t.assignee_snapshot.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Người nhận
                <select required value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">Chọn người phù hợp</option>
                  {people.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.position}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label span-2">
                Lý do
                <textarea
                  required
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button className="button" disabled={action.busy}>
                Chuyển giao
              </button>
            </form>
          )}
          {content.data?.transfers.map((tr: any) => (
            <article className="operations-item" key={tr.id}>
              <b>
                {tr.original_assignee.name} → {tr.replacement_assignee.name}
              </b>
              <span>
                {tr.kind === 'DELEGATION'
                  ? 'Ủy quyền'
                  : tr.kind === 'ESCALATION'
                    ? 'Chuyển cấp quá hạn'
                    : 'Chuyển giao thủ công'}{' '}
                · {fmtDate(tr.occurred_at, true)}
              </span>
              <p>{tr.reason}</p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
