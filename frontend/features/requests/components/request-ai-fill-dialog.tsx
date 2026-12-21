'use client';

import { ErrorBox, Modal } from '@/components/shared';
import type { Field } from '@/features/forms/types';
import {Feedback,recordFeedback} from '@/components/shared/ai-feedback';
import { useAiLimit } from '@/lib/api/use-ai-limit';
import { ApiError } from '@/lib/api/errors';
import { money } from '@/lib/format';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { TbCheck, TbRefresh, TbSparkles } from 'react-icons/tb';
import { suggestRequestValues, type RequestAiFillResult, type RequestAiSuggestions } from '../api';
import type { FormData } from '../types';

function displayValue(value: string | number | boolean, type?: string) {
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (typeof value === 'number') return money(value);
  return type === 'DATE' ? value.split('-').reverse().join('/') : value;
}

export function RequestAiFillDialog({ templateId, templateVersion, requestId, fields, values, onApply, onClose }: {
  templateId: string;
  templateVersion: number;
  requestId?: string;
  fields: Field[];
  values: FormData;
  onApply: (suggestions: RequestAiSuggestions) => void;
  onClose: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const [message, setMessage] = useState('');
  const {seconds, limited} = useAiLimit();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<RequestAiFillResult | null>(null);
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const suggestions = Object.entries(result?.suggestions ?? {});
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
    const description = message.trim();
    if (!description || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError('');
    setResult(null);
    try {
      const result = await suggestRequestValues({
        formTemplateId: templateId, templateVersion, requestId, values, message: description,
      }, controller.signal);
      if (!controller.signal.aborted) setResult(result);
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(limited(error) ? '' : error instanceof ApiError ? error.message : 'Không nhận được phản hồi từ AI. Vui lòng thử lại.');
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <Modal title="Điền nháp bằng AI" onClose={onClose}>
      <div className="request-ai-dialog">
        <form id={id + '-form'} onSubmit={submit} aria-busy={pending}>
          <label className="field-label" htmlFor={id}>
            Mô tả nội dung đơn
            <textarea
              id={id}
              ref={input}
              rows={3}
              maxLength={2000}
              value={message}
              readOnly={pending}
              placeholder={'Mô tả thông tin cần điền, ví dụ ' + fields.slice(0, 3).map((field) => field.label.toLowerCase()).join(', ') + '…'}
              onChange={(event) => setMessage(event.target.value)}
            />
            <small>Chỉ mô tả nội dung cần điền. Tránh nhập thông tin xác thực hoặc dữ liệu nhạy cảm.</small>
          </label>
          {pending && <span className="sr-only" role="status">AI đang đọc nội dung đơn.</span>}
        </form>
        <ErrorBox message={seconds ? 'Tạm giới hạn AI. Thử lại sau ' + seconds + ' giây.' : error} />
        {result?.message && <p className="request-ai-message" role="status">{result.message}</p>}
        {suggestions.length > 0 && (
          <section aria-label="Giá trị AI đề xuất" className="request-ai-result">
            <header className="request-ai-result-head">
              <h3>Giá trị đề xuất</h3>
              <span>{suggestions.length} trường</span>
            </header>
            <dl>
              {suggestions.map(([key, value]) => (
                <div key={key}>
                  <dt>{byKey.get(key)?.label ?? key}</dt>
                  <dd>{displayValue(value, byKey.get(key)?.type)}</dd>
                </div>
              ))}
            </dl>
            <Feedback feature="fill" />
          </section>
        )}
        {Boolean(result?.missingRequired.length) && result?.status !== 'blocked' && result?.status !== 'out_of_scope' && (
          <p className="request-ai-missing">
            Cần bổ sung thêm: <strong>{result?.missingRequired.map((key) => byKey.get(key)?.label ?? key).join(', ')}</strong>.
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>Đóng</button>
          <button
            type="submit"
            form={id + '-form'}
            className={suggestions.length > 0 ? 'button' : 'button primary'}
            disabled={pending || seconds > 0 || !message.trim()}
          >
            {suggestions.length > 0 ? (
              <TbRefresh size={16} aria-hidden="true" />
            ) : (
              <TbSparkles size={17} aria-hidden="true" />
            )}
            {pending ? 'Đang xử lý…' : suggestions.length > 0 ? 'Đề xuất lại' : 'Đề xuất điền'}
          </button>
          {result && suggestions.length > 0 && (
            <button
              type="button"
              className="button primary"
              disabled={pending}
              onClick={() => {
                void recordFeedback('fill', 'apply').catch(() => {});
                onApply(result.suggestions);
              }}
            >
              <TbCheck size={17} aria-hidden="true" />
              Áp dụng đề xuất
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
