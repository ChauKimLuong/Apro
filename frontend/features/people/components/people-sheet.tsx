'use client';
import './people-sheet.css';
import { useState } from 'react';
import { TbDownload, TbFileSpreadsheet, TbUpload } from 'react-icons/tb';
import { Modal, ErrorBox } from '@/components/shared';
import { useAction } from '@/components/shared/use-action';
import { useSession } from '@/features/auth/hooks/use-session';
import { api } from '@/lib/api/client';
type Ref = { id: string; name: string };
type Entry = { fullName: string; email: string; organizationalUnitId: string; positionId: string };
type Person = {
  full_name: string;
  email: string;
  employee_code: string;
  assignments: { unit_name: string; position_name: string; is_primary: boolean }[];
};
export function PeopleSheet({
  people,
  options,
  reload,
}: {
  people: Person[];
  options?: { units: (Ref & { positionIds: string[] })[]; positions: Ref[] };
  reload: () => void;
}) {
  const [open, set] = useState(false),
    [rows, preview] = useState<Entry[]>([]),
    [results, report] = useState<string[]>([]);
  const { confirm } = useSession(),
    action = useAction();
  async function download(blank: boolean) {
    const { Workbook } = (await import('exceljs/dist/exceljs.min.js')).default;
    const book = new Workbook(),
      sheet = book.addWorksheet('Nhân sự');
    sheet.addRow(['Họ tên', 'Email', 'Đơn vị', 'Chức danh', 'Mã nhân viên']);
    if (!blank)
      for (const p of people) {
        const a = p.assignments.find((a) => a.is_primary);
        sheet.addRow([p.full_name, p.email, a?.unit_name, a?.position_name, p.employee_code]);
      }
    sheet.columns.forEach((c) => (c.width = 32));
    sheet.getRow(1).font = { bold: true };
    if (blank && options) {
      const refs = book.addWorksheet('Danh mục');
      refs.addRow(['Đơn vị', 'Chức danh']);
      for (const unit of options.units)
        for (const position of options.positions)
          if (unit.positionIds.includes(position.id)) refs.addRow([unit.name, position.name]);
      refs.columns.forEach((c) => (c.width = 38));
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
    a.download = blank ? 'mau-nhan-su.xlsx' : 'nhan-su.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function read(file: File) {
    preview([]);
    report([]);
    if (!options || file.size > 1048576 || !file.name.toLowerCase().endsWith('.xlsx'))
      throw Error('Chọn tệp .xlsx tối đa 1 MiB.');
    const { Workbook } = (await import('exceljs/dist/exceljs.min.js')).default;
    const book = new Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    const sheet = book.worksheets[0];
    if (!sheet || sheet.rowCount < 2 || sheet.rowCount > 101)
      throw Error('Trang đầu phải có từ 1 đến 100 dòng dữ liệu.');
    const used = new Set(people.map((p) => p.email.toLowerCase())),
      batch: Entry[] = [];
    for (let i = 2; i <= sheet.rowCount; i++) {
      const row = sheet.getRow(i);
      if (!row.hasValues) continue;
      const [fullName, address, unit, position] = [1, 2, 3, 4].map((n) =>
        row.getCell(n).text.trim(),
      );
      const email = address.toLowerCase(),
        units = options.units.filter((x) => x.name === unit),
        positions = options.positions.filter((x) => x.name === position && units[0]?.positionIds.includes(x.id));
      if (units.length === 1 && !positions.length)
        throw Error(`Dòng ${i} không hợp lệ. Chức danh “${position}” không áp dụng cho ${unit}.`);
      if (
        !fullName ||
        !/^\S+@\S+\.\S+$/.test(email) ||
        used.has(email) ||
        units.length !== 1 ||
        positions.length !== 1
      )
        throw Error(
          'Dòng ' +
            i +
            ' có tên hoặc email không hợp lệ, email trùng hoặc danh mục không xác định duy nhất.',
        );
      used.add(email);
      batch.push({
        fullName,
        email,
        organizationalUnitId: units[0].id,
        positionId: positions[0].id,
      });
    }
    preview(batch);
  }
  return (
    <>
      <button
        className="button"
        onClick={() => {
          set(true);
          preview([]);
          report([]);
          action.setError('');
        }}
      >
        Excel
      </button>
      {open && (
        <Modal
          title="Nhập & xuất dữ liệu nhân sự"
          onClose={() => {
            if (!action.busy) set(false);
          }}
        >
          <div className="directory-dialog-form sheet-dialog">
            <div className="sheet-actions-grid">
              <button
                type="button"
                className="button"
                disabled={action.busy}
                onClick={() => action.run(() => download(false))}
              >
                <TbDownload size={17} aria-hidden="true" />
                Xuất danh sách ({people.length})
              </button>
              {options && (
                <button
                  type="button"
                  className="button"
                  disabled={action.busy}
                  onClick={() => action.run(() => download(true))}
                >
                  <TbFileSpreadsheet size={17} aria-hidden="true" />
                  Tải mẫu nhập Excel
                </button>
              )}
            </div>

            {options && (
              <>
                <label
                  className="sheet-drop"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (action.busy) return;
                    const files = e.dataTransfer.files;
                    if (files.length !== 1) {
                      preview([]);
                      action.setError('Chỉ chọn một tệp Excel.');
                      return;
                    }
                    const file = files[0];
                    void action.run(() => read(file));
                  }}
                >
                  <TbUpload size={22} aria-hidden="true" />
                  <strong>Chọn tệp Excel (.xlsx)</strong>
                  <span>hoặc kéo thả tệp vào đây</span>
                  <small>Nhập tối đa 100 nhân sự · 1 MiB</small>
                  <input
                    className="sr-only"
                    type="file"
                    accept=".xlsx"
                    disabled={action.busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void action.run(() => read(f));
                    }}
                  />
                </label>

                {rows.length > 0 && (
                  <div className="sheet-preview-box">
                    <div className="sheet-preview-head">
                      <strong>Xem trước danh sách nhập</strong>
                      <span>{rows.length} nhân sự</span>
                    </div>
                    <ul className="sheet-preview-list">
                      {rows.map((r) => (
                        <li key={r.email}>
                          <strong>{r.fullName}</strong>
                          <span>
                            {r.email} ·{' '}
                            {options.units.find((u) => u.id === r.organizationalUnitId)?.name} ·{' '}
                            {options.positions.find((u) => u.id === r.positionId)?.name}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            {results.length > 0 && (
              <ul className="sheet-result-list" role="status">
                {results.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}

            <ErrorBox message={action.error} />

            <div className="modal-actions">
              <button
                type="button"
                className="button"
                disabled={action.busy}
                onClick={() => set(false)}
              >
                Đóng
              </button>
              {options && rows.length > 0 && (
                <button
                  type="button"
                  className="button primary"
                  disabled={action.busy}
                  onClick={async () => {
                    if (
                      !(await confirm(
                        'Tạo ' + rows.length + ' tài khoản?',
                        'Mỗi nhân sự sẽ được gửi email đăng nhập. Các dòng hợp lệ được lưu riêng.',
                      ))
                    )
                      return;
                    await action.run(async () => {
                      const log: string[] = [];
                      for (const r of rows) {
                        try {
                          const result = await api<{ emailDelivery: string; mailpit: boolean }>('users', 'POST', r);
                          log.push(
                            r.email +
                              (result.emailDelivery === 'SENT'
                                ? (result.mailpit ? ' · Đã tạo, thư ở Mailpit' : ' · Đã tạo, máy chủ đã nhận thư')
                                : ' · Đã tạo, gửi thư thất bại. Dùng Quên mật khẩu khi email hoạt động lại.'),
                          );
                        } catch (e) {
                          log.push(r.email + ' · ' + (e as Error).message);
                        }
                      }
                      report(log);
                      preview([]);
                      reload();
                    });
                  }}
                >
                  {action.busy ? 'Đang tạo…' : `Tạo ${rows.length} tài khoản`}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
