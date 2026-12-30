'use client';

import { ErrorBox, Modal } from '@/components/shared';
import {Feedback,recordFeedback} from '@/components/shared/ai-feedback';
import { useAiLimit } from '@/lib/api/use-ai-limit';
import { ApiError } from '@/lib/api/errors';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { TbCheck, TbSparkles } from 'react-icons/tb';
import { generateAiFormDraft, type AiFormDraft } from '../api';
import { persistedFormFieldTypes } from '../catalog';
import './ai-form-draft-dialog.css';

const messageLimit = 2000;
const typeLabels: Record<string, string> = {
  TEXT: 'Văn bản ngắn',
  TEXTAREA: 'Văn bản dài',
  NUMBER: 'Số',
  DATE: 'Ngày tháng',
  CHECKBOX: 'Ô xác nhận',
  SELECT: 'Danh sách chọn',
};

function draftProblem(draft: AiFormDraft | undefined) {
  if (!draft) return '';
  const unsupported = draft.fields.find((field) => !persistedFormFieldTypes.has(field.type));
  if (unsupported) return `Trường “${unsupported.label}” dùng loại chưa được AI hỗ trợ. Hãy chỉnh mẫu trước khi gửi.`;
  if (!draft.name || draft.name.length > 120) return 'Hãy đặt tên mẫu từ 1 đến 120 ký tự trước khi gửi.';
  if (draft.fields.length > 50) return 'Hãy giảm số trường trong mẫu xuống tối đa 50 trước khi gửi.';
  const invalid = draft.fields.find(({ key, label, type, options = [] }) =>
    !/^[a-z][a-z0-9_]{0,63}$/.test(key) || !label || label.length > 120 ||
    (type === 'SELECT' && (!options.length || options.length > 50 ||
      new Set(options).size !== options.length || options.some((option) => option.length > 120))),
  );
  if (invalid) return `Hãy kiểm tra nhãn, mã hoặc lựa chọn của trường “${invalid.label || invalid.key}” trước khi gửi.`;
  if (new Set(draft.fields.map(({ key }) => key)).size !== draft.fields.length) {
    return 'Mỗi trường cần có một mã riêng. Hãy chỉnh các mã đang trùng trước khi gửi.';
  }
  return '';
}

export function AiFormDraftDialog({ currentDraft, onApply, onClose }: {
  currentDraft?: AiFormDraft;
  onApply: (draft: AiFormDraft) => void;
  onClose: () => void;
}) {
  const [message, setMessage] = useState('');
  const {seconds, limited} = useAiLimit();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [clarification, setClarification] = useState<{ question: string; previousMessage: string } | null>(null);
  const [proposal, setProposal] = useState<{ draft: AiFormDraft; notes: string[] } | null>(null);
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const problem = draftProblem(currentDraft);
  const trimmed = message.trim();
  const tooLong = trimmed.length > messageLimit;
  const revision = Boolean(currentDraft?.fields.length || proposal);
  const proposalKeys = new Set(proposal?.draft.fields.map(({ key }) => key));
  const removed = proposal ? currentDraft?.fields.filter(({ key }) => !proposalKeys.has(key)) ?? [] : [];

  useEffect(() => {
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      request.current?.abort();
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (seconds) return;
    if (problem || !trimmed || tooLong || request.current) return;

    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFeedback('');
    try {
      const result = await generateAiFormDraft({
        message: trimmed,
        previousMessage: clarification?.previousMessage,
        currentDraft: proposal?.draft ?? currentDraft,
      }, controller.signal);
      if (controller.signal.aborted) return;

      if (result.status === 'draft') {
        setProposal(result);
        setClarification(null);
        setMessage('');
        input.current?.focus();
      } else if (result.status === 'needs_clarification') {
        const showClarification = () => {
          const previousMessage = clarification
            ? clarification.previousMessage + '\n' + trimmed
            : trimmed;
          if (previousMessage.length > messageLimit) {
            setClarification(null);
            setMessage(previousMessage);
            setFeedback('Hãy rút gọn phần mô tả để AI có thể xử lý yêu cầu.');
          } else {
            setClarification({ previousMessage, question: result.message });
            setMessage('');
          }
          input.current?.focus();
        };
        showClarification();
      } else {
        setFeedback(result.message);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const errorFeedback = () => {
          if (limited(error)) return '';
          if (error instanceof ApiError) return error.message;
          return 'Không nhận được phản hồi từ AI. Vui lòng thử lại.';
        };
        setFeedback(errorFeedback());
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  const actionCaption = () => {
    if (pending) return 'Đang xử lý…';
    if (clarification) return 'Gửi bổ sung';
    if (revision) return 'Gửi yêu cầu sửa';
    return 'Tạo bản nháp';
  };
  return (
    <Modal title={revision ? 'Chỉnh mẫu bằng AI' : 'Tạo mẫu bằng AI'} onClose={onClose}>
      <div className="studio-ai-dialog">
        <ErrorBox message={problem} />
        {clarification && <p className="studio-ai-question" role="status">{clarification.question}</p>}
        <form id={inputId+'-form'} className="studio-ai-composer" onSubmit={submit} aria-busy={pending}>
          <label className="field-label" htmlFor={inputId}>
            {clarification ? 'Thông tin bổ sung' : revision ? 'Yêu cầu chỉnh sửa' : 'Mô tả mẫu đơn'}
            <textarea
              id={inputId}
              ref={input}
              rows={3}
              maxLength={messageLimit}
              readOnly={pending}
              disabled={Boolean(problem)}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              aria-describedby={inputId + '-hint'}
              placeholder={clarification ? 'Trả lời câu hỏi của AI…' : revision
                ? 'Ví dụ: Thêm ngày cần sử dụng, để tùy chọn.'
                : 'Ví dụ: Tôi muốn một mẫu đề nghị cấp lại mật khẩu.'}
            />
          </label>
          <div className="studio-ai-composer-actions">
            <small id={inputId + '-hint'}>Chỉ mô tả cấu trúc, tránh dữ liệu cá nhân. Nội dung chỉ thay đổi khi bạn áp dụng bản nháp.</small>

          </div>
          {pending && <span className="sr-only" role="status">AI đang xử lý yêu cầu.</span>}
        </form>
        <ErrorBox message={seconds ? "Tạm giới hạn AI. Thử lại sau " + seconds + " giây." : feedback} />
        {proposal && (
          <section className="studio-ai-result" aria-label="Bản nháp đề xuất">
            <header>
              <span role="status">Bản nháp đề xuất · {proposal.draft.fields.length} trường</span>
              <h3>{proposal.draft.name}</h3>
            </header>
            {proposal.draft.fields.length > 0 && (
              <ul className="studio-ai-fields">
                {proposal.draft.fields.map((field) => (
                  <li key={field.key}>
                    <div>
                      <b>{field.label}</b>
                      {Boolean(field.options?.length) && <small>{field.options?.join(' · ')}</small>}
                    </div>
                    <small>{typeLabels[field.type]} · {field.isRequired ? 'Bắt buộc' : 'Tùy chọn'}</small>
                  </li>
                ))}
              </ul>
            )}
            {removed.length > 0 && (
              <p className="studio-ai-removed">Các trường sẽ bỏ khi áp dụng: {removed.map(({ label }) => label).join(', ')}.</p>
            )}
            {proposal.notes.length > 0 && (
              <div className="studio-ai-notes">
                <h4>Cần cấu hình riêng</h4>
                <ul>{proposal.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
              </div>
            )}
            <Feedback feature="form" />
          </section>
        )}
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>Đóng</button>
          <button
            type="submit"
            form={inputId + '-form'}
            className={proposal ? 'button' : 'button primary'}
            disabled={pending || seconds > 0 || !trimmed || tooLong || Boolean(problem)}
          >
            <TbSparkles size={17} aria-hidden="true" />
            {actionCaption()}
          </button>
          {proposal && (
            <button
              type="button"
              className="button primary"
              disabled={pending}
              onClick={() => {
                void recordFeedback('form', 'apply').catch(() => {});
                onApply(proposal.draft);
              }}
            >
              <TbCheck size={17} aria-hidden="true" />
              Áp dụng bản nháp
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
