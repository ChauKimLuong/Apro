'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { ApiError, uncertainOutcome } from '@/lib/api/errors';
import { formDataSignature, isFormData } from '../request-draft';
import type { FormData, RequestDetail } from '../types';

type SubmitBody = { expectedRevision: number; idempotencyKey: string };
type UpdateBody = { expectedRevision: number; formData: FormData };
type CreatePayload = { workflowId: string; formData: FormData };
type Operation = {
  id: string | null;
  revision: number | null;
  createKey: string;
  createUnknown: boolean;
  createPayload: CreatePayload | null;
  submit: SubmitBody | null;
  update: UpdateBody | null;
};
type SaveInput = { workflowId?: string; formData: FormData; submit: boolean };
type SavedRequest = { id: string; recoveredCreate?: FormData };

export class RequestSaver {
  private operation: Operation;
  private storageKey: string | null = null;
  private persistedData: string | null;
  constructor(draft?: Pick<RequestDetail, 'id' | 'revision' | 'form_data'>) {
    this.operation = {
      id: draft?.id ?? null,
      revision: draft?.revision ?? null,
      createKey: crypto.randomUUID(),
      createUnknown: false,
      createPayload: null,
      submit: null,
      update: null,
    };
    this.persistedData = draft ? formDataSignature(draft.form_data) : null;
  }
  get pendingSubmit() {
    return this.operation.submit !== null;
  }
  get creationUnknown() {
    return this.operation.createUnknown;
  }
  get canRetryCreate() {
    return this.operation.createUnknown && this.operation.createPayload !== null;
  }
  private remember() {
    if (!this.storageKey) return;
    try {
      sessionStorage.setItem(this.storageKey, JSON.stringify(this.operation));
    } catch {}
  }
  restore(key: string) {
    if (this.storageKey === key) return;
    this.storageKey = key;
    try {
      const raw: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (!raw || typeof raw !== 'object') return;
      const saved = raw as Partial<Operation>;
      const createPayload = saved.createPayload;
      if (
        (saved.id === null || typeof saved.id === 'string') &&
        (saved.revision === null || Number.isInteger(saved.revision)) &&
        typeof saved.createKey === 'string' &&
        typeof saved.createUnknown === 'boolean' &&
        (saved.submit === null ||
          (saved.submit &&
            Number.isInteger(saved.submit.expectedRevision) &&
            typeof saved.submit.idempotencyKey === 'string')) &&
        (saved.update == null ||
          (Number.isInteger(saved.update.expectedRevision) &&
            isFormData(saved.update.formData)))
      ) {
        this.operation = {
          id: saved.id,
          revision: saved.revision ?? null,
          createKey: saved.createKey,
          createUnknown: saved.createUnknown,
          createPayload:
            createPayload &&
            typeof createPayload.workflowId === 'string' &&
            isFormData(createPayload.formData)
              ? createPayload
              : null,
          submit: saved.submit ?? null,
          update: saved.update ?? null,
        };
        this.persistedData = null;
      }
    } catch {}
  }
  async save(input: SaveInput, localKey: string): Promise<SavedRequest> {
    this.restore(localKey + ':operation');
    const operation = this.operation;
    const recoveringCreate = operation.createUnknown;
    if (recoveringCreate && !operation.createPayload)
      throw new ApiError(
        'Chưa xác định được kết quả tạo đơn. Hãy kiểm tra Yêu cầu của tôi trước khi tạo lại để tránh trùng đơn.',
        409,
        {},
        'CREATE_OUTCOME_UNKNOWN',
      );
    if (!operation.submit) {
      if (operation.update) {
        const current = await api<RequestDetail>('requests/' + operation.id);
        const attempted = operation.update;
        if (
          !['DRAFT', 'RETURNED'].includes(current.status) ||
          (current.revision !== attempted.expectedRevision &&
            !(
              current.revision === attempted.expectedRevision + 1 &&
              formDataSignature(current.form_data) === formDataSignature(attempted.formData)
            ))
        )
          throw new ApiError(
            'Yêu cầu đã được chỉnh sửa ở phiên khác. Nội dung đang nhập được giữ lại; hãy mở chi tiết để kiểm tra.',
            409,
          );
        operation.revision = current.revision;
        this.persistedData = formDataSignature(current.form_data);
        operation.update = null;
        this.remember();
      }
      const signature = formDataSignature(input.formData);
      if (!operation.id) {
        if (!operation.createPayload) {
          if (!input.workflowId) throw new ApiError('Chọn biểu mẫu trước khi lưu yêu cầu.', 400);
          operation.createPayload = {
            workflowId: input.workflowId,
            formData: structuredClone(input.formData),
          };
        }
        operation.createUnknown = true;
        this.remember();
        const attempted = operation.createPayload;
        try {
          const result = await api<RequestDetail>('requests', 'POST', {
            ...attempted,
            idempotencyKey: operation.createKey,
          });
          operation.id = result.id;
          operation.revision = result.revision;
          operation.createUnknown = false;
          operation.createPayload = null;
          this.persistedData = formDataSignature(result.form_data);
          this.remember();
          // Recovery opens the saved request for review before any further mutation.
          if (recoveringCreate) return { id: result.id, recoveredCreate: attempted.formData };
        } catch (error) {
          if (!uncertainOutcome(error)) {
            operation.createUnknown = recoveringCreate;
            operation.createPayload = null;
          }
          this.remember();
          throw error;
        }
      } else if (this.persistedData !== signature) {
        // Reconcile a lost update response before attempting another revision-sensitive write.
        const current = await api<RequestDetail>('requests/' + operation.id);
        if (!['DRAFT', 'RETURNED'].includes(current.status))
          throw new ApiError(
            'Yêu cầu đã đổi trạng thái. Nội dung đang nhập được giữ lại; hãy mở chi tiết để kiểm tra.',
            409,
          );
        if (formDataSignature(current.form_data) === signature) operation.revision = current.revision;
        else {
          operation.update = {
            formData: structuredClone(input.formData),
            expectedRevision: operation.revision!,
          };
          this.remember();
          try {
            const result = await api<RequestDetail>(
              'requests/' + operation.id, 'PUT', operation.update,
            );
            operation.revision = result.revision;
            operation.update = null;
          } catch (error) {
            if (!uncertainOutcome(error)) operation.update = null;
            this.remember();
            throw error;
          }
        }
        this.persistedData = signature;
        this.remember();
      }
      if (!input.submit) return { id: operation.id! };
      operation.submit = {
        expectedRevision: operation.revision!,
        idempotencyKey: crypto.randomUUID(),
      };
      this.remember();
    }
    try {
      await api<RequestDetail>('requests/' + operation.id + '/submit', 'POST', operation.submit);
    } catch (error) {
      if (uncertainOutcome(error)) {
        try {
          const current = await api<RequestDetail>('requests/' + operation.id);
          if (!['DRAFT', 'RETURNED'].includes(current.status)) {
            operation.submit = null;
            this.remember();
            return { id: current.id };
          }
        } catch {
          /* Keep the exact operation body for an explicit retry. */
        }
      } else operation.submit = null;
      this.remember();
      throw error;
    }
    operation.submit = null;
    this.remember();
    return { id: operation.id! };
  }
  complete(localKey: string) {
    try {
      sessionStorage.removeItem(localKey + ':operation');
    } catch {}
  }
}

export function useRequestSave(localKey: string, draft?: RequestDetail) {
  const saver = useRef<RequestSaver | null>(null);
  if (!saver.current) saver.current = new RequestSaver(draft);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [creationStatus, setCreationStatus] = useState<'ready' | 'retry' | 'unknown'>('ready');
  function syncStatus(current: RequestSaver) {
    setPendingSubmit(current.pendingSubmit);
    setCreationStatus(current.canRetryCreate ? 'retry' : current.creationUnknown ? 'unknown' : 'ready');
  }
  const restore = useEffectEvent(() => {
    saver.current = new RequestSaver(draft);
    saver.current.restore(localKey + ':operation');
    syncStatus(saver.current);
  });
  useEffect(() => {
    restore();
  }, [localKey]);
  function reset() {
    saver.current = new RequestSaver(draft);
    syncStatus(saver.current);
  }
  return {
    pendingSubmit,
    creationUnknown: creationStatus !== 'ready',
    canRetryCreate: creationStatus === 'retry',
    reset,
    startNew() {
      saver.current!.complete(localKey);
      reset();
    },
    async save(input: SaveInput) {
      try {
        return await saver.current!.save(input, localKey);
      } finally {
        syncStatus(saver.current!);
      }
    },
    complete() {
      saver.current!.complete(localKey);
    },
  };
}
