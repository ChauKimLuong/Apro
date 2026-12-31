'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { uncertainOutcome } from '@/lib/api/errors';
import { multipart, saveNewRequest, type Attachment } from '../api';
import type { FormData, RequestDetail } from '../types';

type SaveInput = { templateId?: string; templateVersion?: number; formData: FormData; submit: boolean; files?: File[] };
type Attempt = {
  id?: string;
  version?: number;
  direct?: { key: string; signature: string };
};

export function useRequestSave(localKey: string, draft?: RequestDetail) {
  const operation = useRef<Attempt>({});
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [creationUnknown, setCreationUnknown] = useState(false);

  function reset() {
    operation.current = { id: draft?.id, version: draft?.revision };
    setPendingSubmit(false);
    setCreationUnknown(false);
  }
  useEffect(() => {
    reset();
  // A request editor may switch to another template while keeping its component instance.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localKey]);

  function recordFailure(error: unknown, submit: boolean) {
    if (uncertainOutcome(error)) {
      if (submit) setPendingSubmit(true);
      else setCreationUnknown(true);
    } else setPendingSubmit(false);
  }
  return {
    pendingSubmit,
    creationUnknown,
    canRetryCreate: false,
    reset,
    startNew: reset,
    complete: reset,
    async save({ templateId, templateVersion, formData, submit, files = [] }: SaveInput) {
      const attempt = operation.current;
      const values = Object.fromEntries(Object.entries(formData).filter(([, value]) => value !== undefined && value !== null));
      if (!attempt.id) {
        if (!templateId || !templateVersion) throw new Error('Vui lòng chọn lại biểu mẫu.');
        const payload = { formTemplateId: templateId, templateVersion, values };
        const signature = JSON.stringify([payload, files.map(({ name, size, lastModified }) => [name, size, lastModified])]);
        if (submit && attempt.direct?.signature !== signature) {
          attempt.direct = { key: crypto.randomUUID(), signature };
        }
        try {
          const result = await saveNewRequest(payload, submit, files, attempt.direct?.key);
          return { id: result.request.id };
        } catch (error) {
          recordFailure(error, submit);
          throw error;
        }
      }
      const path = 'requests/' + encodeURIComponent(attempt.id);
      if (files.length) {
        const result = await api<{ draftVersion: number; attachments: Attachment[] }>(
          path + '/attachments', 'POST', multipart({ expectedDraftVersion: attempt.version }, files),
        );
        attempt.version = result.draftVersion;
      }
      await api(path + (submit ? '/submit' : '/draft'), submit ? 'POST' : 'PATCH', {
        expectedDraftVersion: attempt.version, values,
      });
      return { id: attempt.id };
    },
  };
}
