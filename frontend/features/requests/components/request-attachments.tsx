'use client';
import { Empty, ErrorBox } from '@/components/shared';
import { useAction } from '@/components/shared/use-action';
import { api, aproFetch } from '@/lib/api/client';
import type { RequestDetail } from '../types';

function releaseDownload(url: string) {
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function useRequestAttachments() {
  const action = useAction();
  return {
    render(request: RequestDetail, reload: () => void) {
      const path = request.taskId
        ? 'approval-tasks/' + request.taskId
        : request.submissionRound
          ? 'requests/' + request.id + '/submissions/' + request.submissionRound
          : 'requests/' + request.id;
      const download = (file: NonNullable<RequestDetail['attachments']>[number]) => action.run(async () => {
        const response = await aproFetch(path + '/attachments/' + file.id);
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = file.fileName;
        link.click();
        releaseDownload(url);
      });
      const removeFile = (id: string) => action.run(async () => {
        await api(path + '/attachments/' + id, 'DELETE', { expectedDraftVersion: request.revision });
        reload();
      }, 'Đã gỡ tệp đính kèm.');
      return (
        <section className="panel panel-pad">
          <ErrorBox message={action.error} />
          {request.attachments?.length ? request.attachments.map((file) => (
            <div key={file.id} className="row-actions">
              <button type="button" className="button" disabled={action.busy} onClick={() => download(file)}>{file.fileName}</button>
              {!!request.canEdit && !request.submissionRound && (
                <button type="button" className="button danger-outline" disabled={action.busy}
                  onClick={() => removeFile(file.id)}>Gỡ tệp</button>
              )}
            </div>
          )) : <Empty title="Chưa có tệp đính kèm" />}
        </section>
      );
    },
  };
}
