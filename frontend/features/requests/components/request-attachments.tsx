'use client';
import { Empty, ErrorBox } from '@/components/shared';
import { useAction } from '@/components/shared/use-action';
import { api, aproFetch } from '@/lib/api/client';
import type { RequestDetail } from '../types';

export function useRequestAttachments() {
  const action = useAction();
  return {
    render(request: RequestDetail, reload: () => void) {
      const path = request.taskId
        ? 'approval-tasks/' + request.taskId
        : request.submissionRound
          ? 'requests/' + request.id + '/submissions/' + request.submissionRound
          : 'requests/' + request.id;
      return (
        <section className="panel panel-pad">
          <ErrorBox message={action.error} />
          {request.attachments?.length ? request.attachments.map((file) => (
            <div key={file.id} className="row-actions">
              <button type="button" className="button" disabled={action.busy} onClick={() => action.run(async () => {
                const response = await aproFetch(path + '/attachments/' + file.id);
                const url = URL.createObjectURL(await response.blob());
                const link = document.createElement('a');
                link.href = url;
                link.download = file.fileName;
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              })}>{file.fileName}</button>
              {!!request.canEdit && !request.submissionRound && (
                <button type="button" className="button danger-outline" disabled={action.busy}
                  onClick={() => action.run(async () => {
                    await api(path + '/attachments/' + file.id, 'DELETE', { expectedDraftVersion: request.revision });
                    reload();
                  }, 'Đã gỡ tệp đính kèm.')}>Gỡ tệp</button>
              )}
            </div>
          )) : <Empty title="Chưa có tệp đính kèm" />}
        </section>
      );
    },
  };
}
