'use client';

import { documentLayouts, documentDecorations, type PrintConfig } from '../types';
import './documents.css';

export function PrintConfigEditor({
  value,
  onChange,
}: {
  value: PrintConfig;
  onChange: (value: PrintConfig) => void;
}) {
  function change(patch: Partial<PrintConfig>) {
    onChange({ ...value, ...patch });
  }
  return (
    <>
    <details className="document-config" open>
      <summary>Bố cục bản in</summary>
      <div className="document-layout-options" role="radiogroup" aria-label="Mẫu trình bày bản in">
        {documentLayouts.map((layout) => (
          <label className="document-layout-option" key={layout.id}>
            <input
              type="radio"
              name="document-layout"
              value={layout.id}
              checked={value.layout === layout.id}
              onChange={() =>
                change({
                  layout: layout.id,
                })
              }
            />
            <span>
              <b>{layout.name}</b>
              <small>{layout.description}</small>
            </span>
          </label>
        ))}
      </div>
      <label className="field-label">
        Khoảng cách trình bày
        <select
          value={value.density}
          onChange={(e) => change({ density: e.target.value as PrintConfig['density'] })}
        >
          <option value="standard">Tiêu chuẩn</option>
          <option value="compact">Gọn cho đơn nhiều thông tin</option>
        </select>
      </label>
    </details>
    <details className="document-config">
      <summary>Đầu trang và nhận diện</summary>
      <label className="field-label">
        Tên đơn vị trên giấy
        <input
          maxLength={150}
          value={value.organization}
          onChange={(e) => change({ organization: e.target.value })}
          placeholder="Tên công ty / đơn vị phát hành"
        />
      </label>
      <label className="field-label">
        Địa chỉ / Liên hệ
        <textarea
          rows={3}
          maxLength={500}
          value={value.contact}
          onChange={(e) => change({ contact: e.target.value })}
        />
      </label>
      <label className="field-label">
        Màu nhận diện
        <select
          value={value.accent}
          onChange={(e) => change({ accent: e.target.value as PrintConfig['accent'] })}
        >
          <option value="navy">Xanh đậm</option>
          <option value="terracotta">Nâu cam</option>
          <option value="slate">Xám</option>
        </select>
      </label>
      <fieldset className="document-decoration-settings">
        <legend>Trang trí giấy</legend>
        <div className="document-decoration-options">
          {documentDecorations.map((decoration) => (
            <label key={decoration.id} className="document-decoration-option">
              <input
                type="radio"
                name="document-decoration"
                value={decoration.id}
                checked={value.decoration === decoration.id}
                onChange={() => change({ decoration: decoration.id })}
              />
              <span
                className={`document-decoration-swatch swatch-${decoration.id}`}
                aria-hidden="true"
              />
              <span>{decoration.name}</span>
            </label>
          ))}
        </div>
        <small>Họa tiết chỉ ở đầu trang đầu tiên. Nội dung, bảng và vùng ký giữ nền trắng.</small>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={value.economy}
            onChange={(e) => change({ economy: e.target.checked })}
          />
          Mặc định dùng bản in đen trắng
        </label>
        <small>
          Bỏ họa tiết và nền màu; giữ nguyên nội dung, bảng và vùng ký. Người in vẫn có thể chọn bản
          có màu khi xem trước.
        </small>
      </fieldset>
    </details>
    <details className="document-config" open>
      <summary>Nội dung đơn</summary>
      <label className="field-label">
        Kính gửi
        <input
          maxLength={200}
          value={value.recipient}
          onChange={(e) => change({ recipient: e.target.value })}
          placeholder="Để trống nếu chứng từ không cần"
        />
      </label>
      <label className="field-label">
        Lời dẫn
        <textarea
          rows={3}
          maxLength={1000}
          value={value.introduction}
          onChange={(e) => change({ introduction: e.target.value })}
        />
      </label>
    </details>
    <details className="document-config">
      <summary>Chữ ký và chân trang</summary>
      <label className="field-label">
        Các vị trí ký
        <textarea
          rows={4}
          maxLength={323}
          value={value.signatures.join('\n')}
          onChange={(e) => change({ signatures: e.target.value.split('\n').slice(0, 4) })}
        />
        <small>
          Mỗi vai trò một dòng, tối đa 4. Dành cho ký trên giấy, độc lập với luồng duyệt.
        </small>
      </label>
      <label className="field-label">
        Chân trang / Điều khoản
        <textarea
          rows={3}
          maxLength={500}
          value={value.footer}
          onChange={(e) => change({ footer: e.target.value })}
        />
      </label>
    </details>
    </>
  );
}
