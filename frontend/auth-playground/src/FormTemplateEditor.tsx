import { useRef, useState } from 'react';
import type {
  AuthError,
  CreateFormTemplateInput,
  CreateFormTemplateResult,
  FormFieldType,
  FormTemplateDraftDetail,
  FormTemplatePresets,
  FormTemplateTargetUnit,
  PresetField,
  TemplatePreset,
} from './api';
import { Feedback, Field, Form, OptionField } from './forms';
import {
  blankTemplate,
  fieldDisplay,
  fieldTypeOptions,
  formTargetUnitLabel,
} from './form-template-presets';
const fieldLimit = 50;

type DraftField = Omit<PresetField, 'options'> & {
  id: number;
  optionsText: string;
  originalOptions: string[];
};
type Draft = {
  code: string;
  name: string;
  fields: DraftField[];
};

function toDraftField(field: PresetField, id: number): DraftField {
  const { key, label, type, isRequired, options = [] } = field;
  return {
    id,
    key,
    label,
    type,
    isRequired,
    optionsText: options.join('\n'),
    originalOptions: options,
  };
}

function nextKey(base: string, fields: DraftField[]) {
  const keys = new Set(fields.map(({ key }) => key.trim()));
  let key = base;
  let suffix = 2;
  while (keys.has(key)) {
    const tail = `_${suffix++}`;
    key = `${base.slice(0, 64 - tail.length)}${tail}`;
  }
  return key;
}

function fieldIssue(fields: PresetField[]) {
  const keys = new Set<string>();
  for (const [index, field] of fields.entries()) {
    const { key, label, type, options = [] } = field;
    const prefix = `Trường ${index + 1}`;
    if (!label) return { index, message: `${prefix} cần có nhãn hiển thị.` };
    if (!/^[a-z][a-z0-9_]*$/.test(key)) {
      return {
        index,
        message: `${prefix} cần mã bắt đầu bằng chữ thường, chỉ dùng chữ thường, số và dấu gạch dưới.`,
      };
    }
    if (keys.has(key))
      return { index, message: `Mã trường "${key}" bị trùng.` };
    keys.add(key);
    if (type !== 'SELECT') continue;
    if (!options.length)
      return { index, message: `${prefix} cần ít nhất một lựa chọn.` };
    if (new Set(options).size !== options.length) {
      return { index, message: `${prefix} có lựa chọn bị trùng.` };
    }
    if (options.length > 50 || options.some((option) => option.length > 120)) {
      return {
        index,
        message: `${prefix} hỗ trợ tối đa 50 lựa chọn, mỗi lựa chọn tối đa 120 ký tự.`,
      };
    }
  }
}

export function FormTemplateEditor({
  presets,
  busy,
  error,
  created,
  initialDraft,
  targetUnits,
  fixedTarget = false,
  onSubmit,
  onNewDraft,
  onOpenDraft,
}: {
  presets: FormTemplatePresets;
  busy: boolean;
  error?: AuthError;
  created?: CreateFormTemplateResult;
  initialDraft?: Pick<FormTemplateDraftDetail, 'code' | 'name' | 'fields' | 'targetOrganizationalUnit' | 'reviewComment' | 'leaveDaysConfig'>;
  targetUnits: FormTemplateTargetUnit[];
  fixedTarget?: boolean;
  onSubmit: (input: CreateFormTemplateInput) => Promise<void>;
  onNewDraft?: () => void;
  onOpenDraft?: (id: string) => Promise<void>;
}) {
  const { fieldPalette, starterTemplates } = presets;
  const selectDefaults =
    fieldPalette.find(({ type }) => type === 'SELECT')?.options ?? [];
  const [draft, setDraft] = useState<Draft | undefined>(() => {
    if (!initialDraft) return undefined;

    const { code, name, fields } = initialDraft;
    return {
      code,
      name,
      fields: fields.map((field, index) => toDraftField(field, index + 1)),
    };
  });
  const [choosing, setChoosing] = useState(!initialDraft);
  const [selectedId, setSelectedId] = useState<number | undefined>(
    initialDraft?.fields.length ? 1 : undefined,
  );
  const [validationMessage, setValidationMessage] = useState<string>();
  const [selectedTargetUnitId, setSelectedTargetUnitId] = useState<string>();
  const [leaveDaysEnabled, setLeaveDaysEnabled] = useState(Boolean(initialDraft?.leaveDaysConfig));
  const [leaveStartId, setLeaveStartId] = useState(() => findInitialLeaveField(initialDraft?.leaveDaysConfig?.startFieldKey));
  const [leaveEndId, setLeaveEndId] = useState(() => findInitialLeaveField(initialDraft?.leaveDaysConfig?.endFieldKey));
  const requiredDates = (draft?.fields ?? []).filter(({ type, isRequired }) => type === 'DATE' && isRequired);

  function findInitialLeaveField(key?: string) {
    const index = initialDraft?.fields.findIndex((field) => field.key === key) ?? -1;
    return index >= 0 ? String(index + 1) : '';
  }
  const savedTargetId = initialDraft?.targetOrganizationalUnit.id;
  const savedTargetAvailable = targetUnits.some(({ id }) => id === savedTargetId);
  const defaultTargetId = initialDraft
    ? (savedTargetAvailable ? savedTargetId : undefined)
    : targetUnits[0]?.id;
  const targetOrganizationalUnitId = selectedTargetUnitId ?? defaultTargetId;
  const nextFieldId = useRef((initialDraft?.fields.length ?? 0) + 1);

  function startFrom(preset: TemplatePreset) {
    const suffix = crypto
      .randomUUID()
      .replaceAll('-', '')
      .slice(0, 12)
      .toUpperCase();
    const fields = preset.fields.map((field) =>
      toDraftField(field, nextFieldId.current++),
    );
    setDraft({ code: `${preset.code}_${suffix}`, name: preset.name, fields });
    setSelectedId(undefined);
    setValidationMessage(undefined);
    setChoosing(false);
    setLeaveDaysEnabled(false);
    setLeaveStartId('');
    setLeaveEndId('');
    onNewDraft?.();
  }

  function updateFields(fields: DraftField[]) {
    setDraft((current) => current && { ...current, fields });
    setValidationMessage(undefined);
  }

  function submit() {
    if (!draft) return;
    if (!targetOrganizationalUnitId) {
      setValidationMessage('Vui lòng chọn đơn vị áp dụng.');
      return;
    }

    const fields = draft.fields.map(
      ({ key, label, type, isRequired, optionsText, originalOptions }) => ({
        key: key.trim(),
        label: label.trim(),
        type,
        isRequired,
        ...(type === 'SELECT' && {
          options:
            optionsText === originalOptions.join('\n')
              ? originalOptions
              : optionsText
                  .split('\n')
                  .map((option) => option.trim())
                  .filter(Boolean),
        }),
      }),
    );

    const issue = fieldIssue(fields);
    if (issue) {
      setSelectedId(draft.fields[issue.index].id);
      setValidationMessage(issue.message);
      return;
    }
    const startField = requiredDates.find(({ id }) => String(id) === leaveStartId);
    const endField = requiredDates.find(({ id }) => String(id) === leaveEndId);
    if (leaveDaysEnabled && (!startField || !endField || startField.id === endField.id)) {
      setValidationMessage('Chọn hai trường ngày bắt buộc khác nhau để tính số ngày nghỉ.');
      return;
    }
    setValidationMessage(undefined);
    return onSubmit({
      code: draft.code.trim(),
      name: draft.name.trim(),
      targetOrganizationalUnitId:
        targetOrganizationalUnitId === savedTargetId ? undefined : targetOrganizationalUnitId,
      fields,
      leaveDaysConfig: leaveDaysEnabled && startField && endField
        ? { startFieldKey: startField.key.trim(), endFieldKey: endField.key.trim(), method: 'WEEKDAYS' }
        : null,
    });
  }

  if (created) {
    const { data } = created;
    return (
      <section className="card template-editor" aria-label="Mẫu vừa lưu">
        <div className="provisioning-result">
          <Feedback message={created.message} />
          <dl className="profile-details">
            <div>
              <dt>Tên mẫu</dt>
              <dd>{data.name}</dd>
            </div>
            <div>
              <dt>Mã mẫu</dt>
              <dd>{data.code}</dd>
            </div>
            <div>
              <dt>Phiên bản</dt>
              <dd>{data.version}</dd>
            </div>
            <div>
              <dt>Trạng thái</dt>
              <dd>Bản nháp</dd>
            </div>
            <div>
              <dt>Đơn vị áp dụng</dt>
              <dd>{formTargetUnitLabel(data.targetOrganizationalUnit)}</dd>
            </div>
            <div>
              <dt>Số trường</dt>
              <dd>{data.fields.length}</dd>
            </div>
          </dl>
          <button
            className="secondary"
            type="button"
            disabled={busy}
            onClick={() => void onOpenDraft?.(data.id)}
          >
            Mở mẫu vừa lưu
          </button>
          <button
            className="secondary"
            type="button"
            onClick={() => {
              setDraft(undefined);
              setChoosing(true);
              setSelectedId(undefined);
              setSelectedTargetUnitId(undefined);
              onNewDraft?.();
            }}
          >
            Tạo mẫu khác
          </button>
        </div>
      </section>
    );
  }

  if (choosing || !draft) {
    return (
      <section
        className="card template-editor template-gallery"
        aria-labelledby="template-gallery-title"
      >
        <div className="template-fields-heading">
          <h2 id="template-gallery-title">Chọn mẫu khởi đầu</h2>
          {draft && (
            <button
              className="secondary"
              type="button"
              onClick={() => setChoosing(false)}
            >
              Tiếp tục soạn mẫu
            </button>
          )}
        </div>
        <p>
          {draft
            ? 'Chọn mẫu khác sẽ thay tên và bộ trường đang soạn.'
            : 'Dùng bộ trường có sẵn, rồi đổi tên mẫu và lưu nháp.'}
        </p>
        <div className="template-gallery-grid">
          {[...starterTemplates, blankTemplate].map((preset) => (
            <button
              className="template-preset-card"
              type="button"
              key={preset.code}
              onClick={() => startFrom(preset)}
            >
              <span className="template-preset-count">
                {preset.fields.length} trường
              </span>
              <strong>{preset.name || 'Mẫu trống'}</strong>
              <span className="template-preset-description">
                {preset.description}
              </span>
              <span className="template-preset-action">
                Dùng mẫu <span aria-hidden="true">→</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  const selectedIndex = draft.fields.findIndex(({ id }) => id === selectedId);
  const selected = draft.fields[selectedIndex];

  function addField(preset: PresetField) {
    if (!draft || draft.fields.length >= fieldLimit) return;
    const field = toDraftField(
      { ...preset, key: nextKey(preset.key, draft.fields) },
      nextFieldId.current++,
    );
    updateFields([...draft.fields, field]);
    setSelectedId(field.id);
  }

  function updateSelected(changes: Partial<Omit<DraftField, 'id'>>) {
    if (!draft || !selected) return;
    updateFields(
      draft.fields.map((field) =>
        field.id === selected.id ? { ...field, ...changes } : field,
      ),
    );
  }

  function moveSelected(offset: number) {
    if (!draft || !selected) return;
    const to = selectedIndex + offset;
    if (to < 0 || to >= draft.fields.length) return;
    const fields = [...draft.fields];
    fields.splice(selectedIndex, 1);
    fields.splice(to, 0, selected);
    updateFields(fields);
  }

  function removeSelected() {
    if (!draft || !selected) return;
    const fields = draft.fields.filter(({ id }) => id !== selected.id);
    updateFields(fields);
    setSelectedId(fields[Math.min(selectedIndex, fields.length - 1)]?.id);
  }

  return (
    <section className="card template-editor" aria-label="Thiết kế mẫu nháp">
      <Form
        label={initialDraft ? 'Lưu phiên bản mới' : 'Lưu mẫu nháp'}
        busy={busy}
        error={error}
        onSubmit={submit}
      >
        <fieldset className="template-fields" disabled={busy}>
          <div className="template-fields-heading">
            <h2>Thông tin mẫu</h2>
            {!initialDraft && (
              <button
                className="secondary"
                type="button"
                onClick={() => setChoosing(true)}
              >
                Đổi mẫu khởi đầu
              </button>
            )}
          </div>
          {initialDraft?.reviewComment && (
            <section className="template-review-note" aria-label="Góp ý kiểm duyệt">
              <h3>Góp ý kiểm duyệt</h3>
              <p>{initialDraft.reviewComment}</p>
            </section>
          )}
          <div className="provisioning-selects">
            <Field
              name="name"
              label="Tên mẫu"
              maxLength={120}
              placeholder="Ví dụ: Đề nghị mua thiết bị"
              value={draft.name}
              error={error?.fields.name}
              onChange={(event) => {
                const name = event.target.value;
                setDraft((current) => current && { ...current, name });
              }}
            />
            <Field
              name="code"
              label="Mã mẫu"
              pattern="[A-Z][A-Z0-9_]*"
              maxLength={64}
              value={draft.code}
              readOnly={!!initialDraft}
              hint={
                initialDraft
                  ? undefined
                  : 'Mã được tạo sẵn. Có thể sửa nếu cần.'
              }
              error={error?.fields.code}
              onChange={(event) => {
                const code = event.target.value.toUpperCase();
                setDraft((current) => current && { ...current, code });
              }}
            />
          </div>
          <label className="field">
            <span id="form-target-unit-label">Đơn vị áp dụng</span>
            <select
              required
              disabled={fixedTarget}
              aria-labelledby="form-target-unit-label"
              aria-describedby="form-target-unit-help"
              value={targetOrganizationalUnitId ?? ''}
              onChange={(event) => setSelectedTargetUnitId(event.currentTarget.value)}
            >
              <option value="" disabled>
                {targetUnits.length ? 'Chọn đơn vị áp dụng' : 'Chưa có đơn vị áp dụng'}
              </option>
              {targetUnits.map((unit) => (
                <option key={unit.id} value={unit.id}>{formTargetUnitLabel(unit)}</option>
              ))}
            </select>
            <small id="form-target-unit-help">
              {initialDraft && !savedTargetAvailable && !selectedTargetUnitId
                ? 'Đơn vị áp dụng đã lưu nằm ngoài các lựa chọn hiện tại. Vui lòng chọn lại.'
                : 'Mẫu áp dụng cho đơn vị đã chọn và tất cả đơn vị trực thuộc.'}
            </small>
          </label>
          <section className="template-fields" aria-label="Tính số ngày nghỉ">
            <label className="template-field-required">
              <input type="checkbox" checked={leaveDaysEnabled} onChange={(event) => {
                setLeaveDaysEnabled(event.currentTarget.checked);
                setValidationMessage(undefined);
              }} />
              <span>Tự tính số ngày nghỉ</span>
            </label>
            {leaveDaysEnabled && (
              <>
                <p className="field-hint">Tính từ ngày bắt đầu đến ngày kết thúc, bỏ thứ Bảy và Chủ nhật. Hãy đặt hai trường ngày là bắt buộc.</p>
                <div className="provisioning-selects">
                  <OptionField name="leaveStart" label="Trường ngày bắt đầu nghỉ" required={false}
                    value={requiredDates.some(({ id }) => String(id) === leaveStartId) ? leaveStartId : ''}
                    options={requiredDates.filter(({ id }) => String(id) !== leaveEndId).map(({ id, label }) => ({ id: String(id), name: label }))}
                    onChange={setLeaveStartId} />
                  <OptionField name="leaveEnd" label="Trường ngày kết thúc nghỉ" required={false}
                    value={requiredDates.some(({ id }) => String(id) === leaveEndId) ? leaveEndId : ''}
                    options={requiredDates.filter(({ id }) => String(id) !== leaveStartId).map(({ id, label }) => ({ id: String(id), name: label }))}
                    onChange={setLeaveEndId} />
                </div>
              </>
            )}
          </section>
          <div className="template-workbench">
            <aside
              className="template-palette"
              aria-labelledby="template-palette-title"
            >
              <h2 id="template-palette-title">Thành phần</h2>
              <p>Chọn để thêm vào mẫu.</p>
              <div className="template-palette-items">
                {fieldPalette.map((preset) => (
                  <button
                    className="template-palette-item"
                    type="button"
                    aria-label={`Thêm ${preset.label}`}
                    disabled={draft.fields.length >= fieldLimit}
                    key={preset.key}
                    onClick={() => addField(preset)}
                  >
                    <span className="template-palette-mark" aria-hidden="true">
                      {fieldDisplay[preset.type].mark}
                    </span>
                    <span>{preset.label}</span>
                    <span aria-hidden="true">+</span>
                  </button>
                ))}
              </div>
            </aside>

            <section
              className="template-canvas"
              aria-labelledby="template-canvas-title"
            >
              <div className="template-fields-heading">
                <h2 id="template-canvas-title">Xem trước</h2>
                <span className="template-count">
                  {draft.fields.length} trường
                </span>
              </div>
              <div className="template-sheet">
                <div className="template-sheet-header">
                  <span>{draft.code || 'Mã mẫu'}</span>
                  <h3>{draft.name.trim() || 'Tên mẫu'}</h3>
                </div>
                {draft.fields.length === 0 ? (
                  <p className="template-sheet-empty">
                    Chọn thành phần bên cạnh để thêm trường.
                  </p>
                ) : (
                  <div className="template-preview-fields">
                    {draft.fields.map((field, index) => (
                      <button
                        className="template-preview-field"
                        type="button"
                        key={field.id}
                        aria-label={`Chỉnh trường ${index + 1} · ${field.label || 'Chưa đặt tên'}`}
                        aria-pressed={field.id === selectedId}
                        onClick={() => setSelectedId(field.id)}
                      >
                        <strong>
                          {field.label.trim() || 'Chưa đặt tên'}
                          {field.isRequired && (
                            <span className="template-required-mark"> *</span>
                          )}
                        </strong>
                        <span aria-hidden="true">
                          {fieldDisplay[field.type].placeholder}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <aside
              className="template-inspector"
              aria-labelledby="template-inspector-title"
            >
              <h2 id="template-inspector-title">Thuộc tính</h2>
              {selected ? (
                <div className="template-inspector-fields">
                  <Field
                    label="Nhãn hiển thị"
                    required={false}
                    maxLength={120}
                    value={selected.label}
                    onChange={(event) =>
                      updateSelected({ label: event.target.value })
                    }
                  />
                  <OptionField
                    name="field-type"
                    label="Kiểu dữ liệu"
                    options={fieldTypeOptions}
                    value={selected.type}
                    onChange={(value) => {
                      const type = value as FormFieldType;
                      updateSelected({
                        type,
                        ...(type === 'SELECT' &&
                          !selected.optionsText.trim() && {
                            optionsText: selectDefaults.join('\n'),
                          }),
                      });
                    }}
                  />
                  {selected.type === 'SELECT' && (
                    <div className="field">
                      <label htmlFor="template-field-options">Lựa chọn</label>
                      <textarea
                        id="template-field-options"
                        aria-describedby="template-field-options-hint"
                        rows={4}
                        value={selected.optionsText}
                        onChange={(event) =>
                          updateSelected({ optionsText: event.target.value })
                        }
                      />
                      <p
                        className="field-hint"
                        id="template-field-options-hint"
                      >
                        Mỗi lựa chọn một dòng.
                      </p>
                    </div>
                  )}
                  <label className="template-field-required">
                    <input
                      type="checkbox"
                      checked={selected.isRequired}
                      onChange={(event) =>
                        updateSelected({ isRequired: event.target.checked })
                      }
                    />
                    Trường bắt buộc
                  </label>
                  <details className="template-field-key">
                    <summary>Mã trường</summary>
                    <Field
                      label="Mã trường dữ liệu"
                      required={false}
                      maxLength={64}
                      value={selected.key}
                      onChange={(event) =>
                        updateSelected({ key: event.target.value })
                      }
                    />
                  </details>
                  <div className="template-field-actions">
                    <button
                      className="secondary"
                      type="button"
                      disabled={selectedIndex === 0}
                      onClick={() => moveSelected(-1)}
                    >
                      Lên
                    </button>
                    <button
                      className="secondary"
                      type="button"
                      disabled={selectedIndex === draft.fields.length - 1}
                      onClick={() => moveSelected(1)}
                    >
                      Xuống
                    </button>
                    <button
                      className="secondary"
                      type="button"
                      onClick={removeSelected}
                    >
                      Xóa trường
                    </button>
                  </div>
                </div>
              ) : (
                <p>Chọn một trường trong bản xem trước để chỉnh.</p>
              )}
            </aside>
          </div>
        </fieldset>
        {validationMessage && (
          <p className="notice notice-error" role="alert">
            {validationMessage}
          </p>
        )}
      </Form>
    </section>
  );
}
