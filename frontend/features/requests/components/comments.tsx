'use client';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { useAction } from '@/components/shared/use-action';
import { ErrorBox, Loading } from '@/components/shared';
import { fmtDate } from '@/lib/format';
type Note = { id: string; body: string; createdAt: string; author: { user: { fullName: string } } };
export function Comments({ id }: { id: string }) {
  const path = 'requests/' + id + '/comments';
  const thread = useResource<Note[]>(path);
  const [body, setBody] = useState('');
  const action = useAction();
  return (
    <section className="panel panel-pad">
      <div className="actions">
        <h2>Trao đổi trong đơn</h2>
        <button type="button" className="button" disabled={thread.loading} onClick={thread.reload}>
          Làm mới
        </button>
      </div>
      <p>Người gửi và người xử lý đơn có thể đọc nội dung trao đổi qua các vòng duyệt.</p>
      <ErrorBox message={thread.error || action.error} />
      {thread.loading ? (
        <Loading />
      ) : thread.data?.length === 0 ? (
        <p>Chưa có tin nhắn.</p>
      ) : (
        <ol className="timeline">
          {thread.data?.map((note) => (
            <li key={note.id}>
              <b>{note.author.user.fullName}</b> · <time>{fmtDate(note.createdAt, true)}</time>
              <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{note.body}</p>
            </li>
          ))}
        </ol>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!body.trim() || action.busy) return;
          void action.run(async () => {
            await api(path, 'POST', { body: body.trim() });
            setBody('');
            thread.reload();
          }, 'Đã gửi tin nhắn.');
        }}
      >
        <label className="field-label">
          Nội dung trao đổi
          <textarea
            rows={3}
            required
            maxLength={1000}
            value={body}
            disabled={action.busy}
            onChange={(event) => setBody(event.target.value)}
          />
        </label>
        <button className="button primary" disabled={!body.trim() || action.busy || !!thread.error}>
          Gửi tin nhắn
        </button>
      </form>
    </section>
  );
}
