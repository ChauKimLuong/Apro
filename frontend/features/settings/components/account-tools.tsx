'use client';
import { useRef, useState, useEffect } from 'react';
import { Avatar, Modal, ErrorBox } from '@/components/shared';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { useSession } from '@/features/auth/hooks/use-session';
import { TbCamera } from 'react-icons/tb';
import './account-tools.css';

export function Photo() {
  const { actor, notify, confirm } = useSession();
  const [open, set] = useState(false),
    [src, image] = useState<HTMLImageElement | null>(null),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const [fine, setFine] = useState(false);
  const [crop, move] = useState([1, 0, 0]);
  const drag = useRef<{ x: number; y: number; crop: number[] } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const info = useResource<{ avatarKey: string | null; phone: string | null }>('profile');
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!src || !ctx) return;
    const [zoom, x, y] = crop;
    const size = Math.min(src.width, src.height) / zoom;
    ctx.drawImage(
      src,
      ((src.width - size) * (x + 100)) / 200,
      ((src.height - size) * (y + 100)) / 200,
      size,
      size,
      0,
      0,
      320,
      320,
    );
  }, [src, crop]);
  function close() {
    setFine(false);
    set(false);
    image(null);
    fail('');
  }
  async function save(remove = false) {
    if (
      remove &&
      !(await confirm('Gỡ ảnh đại diện?', 'Apro sẽ hiển thị lại chữ cái đầu tên của bạn.'))
    )
      return;
    wait(true);
    try {
      let data = remove ? null : canvas.current?.toDataURL('image/webp', 0.86);
      for (const quality of [0.75, 0.6, 0.45]) {
        if (!data || data.length <= 96000) break;
        data = canvas.current?.toDataURL('image/webp', quality);
      }
      await api('profile/photo', 'POST', { image: data });
      window.dispatchEvent(new Event('apro-photo'));
      info.reload();
      close();
      notify('Đã cập nhật ảnh đại diện.');
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="avatar-edit"
        aria-label="Đổi ảnh đại diện"
        onClick={() => set(true)}
      >
        <Avatar name={actor.fullName} id={actor.userId} />
        <span className="photo-label">
          <TbCamera size={17} /> Đổi ảnh
        </span>
      </button>
      {open && (
        <Modal title="Ảnh đại diện" onClose={close}>
          <div className="photo-editor">
            {src ? (
              <>
                <canvas
                  width="320"
                  height="320"
                  ref={canvas}
                  aria-label="Kéo để căn ảnh hoặc dùng thanh trượt"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current = { x: e.clientX, y: e.clientY, crop };
                  }}
                  onLostPointerCapture={() => {
                    drag.current = null;
                  }}
                  onPointerMove={(e) => {
                    const start = drag.current;
                    if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const [zoom, x, y] = start.crop;
                    const size = Math.min(src.width, src.height) / zoom;
                    const offset = (value: number, delta: number, length: number) =>
                      length <= size
                        ? value
                        : Math.max(
                            -100,
                            Math.min(
                              100,
                              Math.round(
                                value -
                                  (200 * delta * size) /
                                    e.currentTarget.clientWidth /
                                    (length - size),
                              ),
                            ),
                          );
                    move([
                      zoom,
                      offset(x, e.clientX - start.x, src.width),
                      offset(y, e.clientY - start.y, src.height),
                    ]);
                  }}
                />
                <button className="button" type="button" onClick={() => move([1, 0, 0])}>
                  Đặt lại
                </button>
              </>
            ) : (
              <Avatar name={actor.fullName} id={actor.userId} />
            )}
            <label className="button">
              Chọn ảnh
              <input
                className="sr-only"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  image(null);
                  fail('');
                  if (
                    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
                    file.size > 5 * 1024 * 1024
                  ) {
                    fail('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.');
                    return;
                  }
                  const img = new Image();
                  const url = URL.createObjectURL(file);
                  img.src = url;
                  try {
                    await img.decode();
                    move([1, 0, 0]);
                    image(img);
                  } catch {
                    fail('Không đọc được ảnh.');
                  } finally {
                    URL.revokeObjectURL(url);
                  }
                }}
              />
            </label>
            <small>JPG, PNG hoặc WebP · Tối đa 5 MB</small>
            {src &&
              ['Phóng to', 'Dịch ngang', 'Dịch dọc'].map((label, i) => (
                <div key={label}>
                  {i === 1 && <button type="button" className="button small-button" aria-expanded={fine} onClick={() => setFine(!fine)}>Căn chỉnh bằng bàn phím</button>}
                  {(i === 0 || fine) && <label className="crop-row">
                  {label}
                  <input
                    type="range"
                    min={i ? -100 : 1}
                    max={i ? 100 : 4}
                    step={i ? 1 : 0.05}
                    value={crop[i]}
                    onChange={(e) =>
                      move(crop.map((n, j) => (i === j ? Number(e.target.value) : n)))
                    }
                  />
                </label>}
                </div>
              ))}
            <ErrorBox message={error} />
          </div>
          <div className="modal-actions">
            {info.data?.avatarKey && (
              <button className="button" disabled={busy} onClick={() => save(true)}>
                Gỡ ảnh
              </button>
            )}
            <button className="button" onClick={close}>
              Hủy
            </button>
            <button className="button primary" disabled={!src || busy} onClick={() => save()}>
              Lưu ảnh
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Phone() {
  const { notify } = useSession();
  const info = useResource<{ phone: string | null }>('profile');
  const [error, fail] = useState('');
  return (
    <form
      className="phone-edit"
      onSubmit={async (e) => {
        e.preventDefault();
        fail('');
        const phone = String(new FormData(e.currentTarget).get('phone')).replace(/[\s.-]/g, '');
        try {
          await api('profile/phone', 'PATCH', { phone });
          info.reload();
          notify('Đã cập nhật số điện thoại.');
        } catch (e) {
          fail((e as Error).message);
        }
      }}
    >
      <label>
        Số điện thoại
        <input
          key={info.data?.phone ?? String(info.loading)}
          name="phone"
          type="tel"
          placeholder="Chưa cập nhật"
          defaultValue={info.data?.phone ?? ''}
        />
      </label>
      <button disabled={!info.data} className="button">
        Lưu
      </button>
      <ErrorBox message={error || info.error} />
    </form>
  );
}
export function Sessions() {
  const rows =
    useResource<
      { id: string; device: string; current: boolean; signedInAt: string; expiresAt: string }[]
    >('profile/sessions');
  const { confirm, notify } = useSession();
  async function revoke(id: string) {
    if (!(await confirm('Đăng xuất thiết bị khác?', 'Các phiên đã chọn sẽ cần đăng nhập lại.')))
      return;
    try {
      await api('profile/revoke', 'POST', { id });
      rows.reload();
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <section className="panel session-list">
      <h2 className="sr-only">Phiên đăng nhập</h2>
        {(rows.data?.length ?? 0) > 1 && (
          <button className="button" onClick={() => revoke('others')}>
            Đăng xuất tất cả phiên khác
          </button>
        )}
      <ErrorBox message={rows.error} />
      {rows.data
        ?.slice()
        .sort((a, b) => Number(b.current) - Number(a.current))
        .map((s) => (
          <div key={s.id}>
            <span>
              <strong>{s.device || 'Trình duyệt'}</strong>
              <time dateTime={s.signedInAt}>{new Date(s.signedInAt).toLocaleString('vi-VN')}</time>
            </span>
            {s.current ? (
              <b>Đang dùng</b>
            ) : (
              <button className="button" onClick={() => revoke(s.id)}>
                Đăng xuất
              </button>
            )}
          </div>
        ))}
    </section>
  );
}
export function EditPerson({
  person,
  reload,
}: {
  person: { user_id: string; full_name: string; email: string };
  reload: () => void;
}) {
  const [edit, set] = useState(false),
    [error, fail] = useState('');
  const { notify, confirm, actor, refresh } = useSession();
  if (!edit)
    return (
      <button className="button" onClick={() => set(true)}>
        Sửa họ tên và email
      </button>
    );
  return (
    <form
      className="phone-edit"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.currentTarget));
        if (
          body.email !== person.email &&
          !(await confirm(
            'Đổi email đăng nhập?',
            'Các phiên của tài khoản và mã đặt lại mật khẩu cũ sẽ hết hiệu lực.',
          ))
        )
          return;
        try {
          await api('profile/employee/' + person.user_id, 'PATCH', body);
          set(false);
          reload();
          if (person.user_id === actor.userId) await refresh();
          notify('Đã lưu hồ sơ.');
        } catch (e) {
          fail((e as Error).message);
        }
      }}
    >
      <label>
        Họ tên
        <input name="fullName" maxLength={100} required defaultValue={person.full_name} />
      </label>
      <label>
        Email công việc
        <input name="email" type="email" required defaultValue={person.email} />
      </label>
      <button type="button" className="button" onClick={() => set(false)}>
        Hủy
      </button>
      <button className="button primary">Lưu</button>
      <ErrorBox message={error} />
    </form>
  );
}
