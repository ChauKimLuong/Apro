'use client';
import { MoneyInput } from '@/components/shared/money-input';
import type { Field } from '@/features/forms/types';
import { isMoneyField } from '@/lib/format/money-input';
import { workflowStepName } from '../lib/workflow-graph';
import { selectorLabels, operatorLabels, ops, initialValue } from '../lib/workflow-editor';
import type { Selector, Rule, Step, WorkflowDirectory } from '../types';
import {
  TbArrowDown as ArrowDown,
  TbArrowUp as ArrowUp,
  TbTrash as Trash,
  TbPlus as Plus,
} from 'react-icons/tb';

type Props = {
  step: Step;
  index: number;
  stepCount: number;
  fields: Field[];
  directory: WorkflowDirectory;
  canEdit: boolean;
  busy: boolean;
  onChange: (step: Step) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
};

export function WorkflowStepEditor({
  step: s,
  index,
  stepCount,
  fields,
  directory: dir,
  canEdit: edit,
  busy,
  onChange,
  onMove,
  onRemove,
}: Props) {
  return (
    <section className="panel panel-pad workflow-step-card" key={s.id}>
      <div className="workflow-step-header">
        <span className="workflow-step-number">{index + 1}</span>
        <label className="field-label workflow-step-name">
          Tên bước
          <input
            disabled={!edit || busy}
            value={workflowStepName(s.name)}
            maxLength={150}
            onChange={(e) => onChange({ ...s, name: e.target.value })}
          />
        </label>
        {edit && (
          <div className="actions">
            <button
              className="button icon"
              aria-label={`Di chuyển bước ${index + 1} lên`}
              disabled={index === 0 || busy}
              onClick={() => onMove(-1)}
            >
              <ArrowUp size={18} />
            </button>
            <button
              className="button icon"
              aria-label={`Di chuyển bước ${index + 1} xuống`}
              disabled={index === stepCount - 1 || busy}
              onClick={() => onMove(1)}
            >
              <ArrowDown size={18} />
            </button>
            <button
              className="button icon danger-outline"
              aria-label={`Xóa bước ${index + 1}`}
              disabled={stepCount === 1 || busy}
              onClick={onRemove}
            >
              <Trash size={18} />
            </button>
          </div>
        )}
      </div>
      <fieldset disabled={!edit || busy} className="workflow-fieldset">
        <label className="field-label">
          Cách kết hợp quyết định
          <select value={s.mode} onChange={(e) => onChange({ ...s, mode: e.target.value })}>
            <option value="ALL">ALL — Tất cả người được giao phải đồng ý</option>
            <option value="ANY">ANY — Một người đồng ý là đủ</option>
          </select>
        </label>
        <p className="helper">
          {s.mode === 'ALL'
            ? 'Một người từ chối sẽ dừng quy trình.'
            : 'Chỉ từ chối khi tất cả đều từ chối; nhiệm vụ dư được hủy khi đã có một đồng ý.'}{' '}
          Trả bổ sung sẽ dừng vòng xử lý hiện tại.
        </p>
        <h3>Người duyệt</h3>
        {s.assignees.map((x, i) => {
          const patch = (next: Selector) =>
            onChange({
              ...s,
              assignees: s.assignees.map((v, j) => (i === j ? next : v)),
            });
          return (
            <div className="workflow-selector" key={i}>
              <label className="field-label">
                Quy tắc {i + 1}
                <select
                  value={x.type}
                  onChange={(e) =>
                    patch({
                      type: e.target.value,
                      ...(e.target.value === 'MANAGER_LEVEL' ? { level: 1 } : {}),
                    })
                  }
                >
                  {Object.entries(selectorLabels).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              {x.type === 'MANAGER_LEVEL' && (
                <label className="field-label">
                  Cấp quản lý
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={x.level || 1}
                    onChange={(e) => patch({ ...x, level: Number(e.target.value) })}
                  />
                </label>
              )}
              {['POSITION', 'ASSIGNMENT', 'ROLE'].includes(x.type) && (
                <label className="field-label">
                  {x.type === 'POSITION'
                    ? 'Chức danh'
                    : x.type === 'ROLE'
                      ? 'Vai trò'
                      : 'Nhân sự / phân công'}
                  <select
                    value={x.positionId || x.assignmentId || x.roleId || ''}
                    onChange={(e) =>
                      patch({
                        ...x,
                        ...(x.type === 'POSITION'
                          ? { positionId: e.target.value }
                          : x.type === 'ROLE'
                            ? { roleId: e.target.value }
                            : { assignmentId: e.target.value }),
                      })
                    }
                  >
                    <option value="">Chọn…</option>
                    {(x.type === 'POSITION'
                      ? dir.positions
                      : x.type === 'ROLE'
                        ? dir.roles
                        : dir.assignments
                    ).map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.full_name
                          ? `${a.full_name} · ${a.position_name} · ${a.unit_name}`
                          : a.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {['POSITION', 'ROLE', 'UNIT_HEAD'].includes(x.type) && (
                <label className="field-label">
                  Đơn vị
                  <select
                    value={x.unitId || ''}
                    onChange={(e) => patch({ ...x, unitId: e.target.value || undefined })}
                  >
                    <option value="">
                      {x.type === 'UNIT_HEAD'
                        ? 'Đơn vị gần nhất có trưởng đơn vị'
                        : 'Không giới hạn đơn vị'}
                    </option>
                    {dir.units.map((u: any) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                className="button icon danger-outline"
                aria-label={`Xóa quy tắc người duyệt ${i + 1}`}
                disabled={s.assignees.length === 1}
                onClick={() =>
                  onChange({
                    ...s,
                    assignees: s.assignees.filter((_, j) => j !== i),
                  })
                }
              >
                <Trash size={18} />
              </button>
            </div>
          );
        })}
        <button
          className="button"
          disabled={s.assignees.length >= 12}
          onClick={() =>
            onChange({
              ...s,
              assignees: [...s.assignees, { type: 'DIRECT_MANAGER' }],
            })
          }
        >
          <Plus size={17} />
          Thêm người / nhóm duyệt
        </button>
        <div className="operations-sla-editor">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={!!s.sla}
              onChange={(e) =>
                onChange({
                  ...s,
                  sla: e.target.checked ? { minutes: 1440, remindBeforeMinutes: 60 } : undefined,
                })
              }
            />
            Theo dõi thời hạn xử lý (SLA)
          </label>
          {s.sla && (
            <div className="operations-grid">
              <label className="field-label">
                Hạn xử lý (phút)
                <input
                  type="number"
                  min={1}
                  max={43200}
                  value={s.sla.minutes}
                  onChange={(e) =>
                    onChange({
                      ...s,
                      sla: { ...s.sla!, minutes: Number(e.target.value) },
                    })
                  }
                />
              </label>
              <label className="field-label">
                Nhắc trước hạn (phút)
                <input
                  type="number"
                  min={0}
                  max={s.sla.minutes}
                  value={s.sla.remindBeforeMinutes}
                  onChange={(e) =>
                    onChange({
                      ...s,
                      sla: { ...s.sla!, remindBeforeMinutes: Number(e.target.value) },
                    })
                  }
                />
              </label>
              <label className="field-label">
                Chuyển cấp khi quá hạn
                <select
                  value={s.sla.escalationAssignmentId || ''}
                  onChange={(e) =>
                    onChange({
                      ...s,
                      sla: {
                        ...s.sla!,
                        escalationAssignmentId: e.target.value || undefined,
                      },
                    })
                  }
                >
                  <option value="">Chỉ nhắc và ghi nhận quá hạn</option>
                  {dir.assignments.map((person: any) => (
                    <option key={person.id} value={person.id}>
                      {person.full_name} · {person.position_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <p className="helper">
            Hạn tính từ khi bước bắt đầu, theo thời gian liên tục. Chuyển cấp vẫn cần người nhận có
            quyền và độc lập với người gửi.
          </p>
        </div>
        <div className="workflow-condition-heading">
          <h3>Điều kiện chạy bước</h3>
          {index === 0 ? (
            <span className="helper">Bước đầu luôn chạy</span>
          ) : (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={!!s.when}
                onChange={(e) =>
                  onChange({
                    ...s,
                    when: e.target.checked
                      ? {
                          mode: 'ALL',
                          conditions: [
                            {
                              field: fields[0]?.key || '',
                              operator: 'EQ',
                              value: initialValue(fields[0]),
                            },
                          ],
                        }
                      : undefined,
                  })
                }
              />
              Chỉ chạy khi dữ liệu phù hợp
            </label>
          )}
        </div>
        {s.when && (
          <>
            <label className="field-label">
              Kết hợp điều kiện
              <select
                value={s.when.mode}
                onChange={(e) => onChange({ ...s, when: { ...s.when!, mode: e.target.value } })}
              >
                <option value="ALL">AND — Tất cả điều kiện đúng</option>
                <option value="ANY">OR — Một điều kiện đúng</option>
              </select>
            </label>
            {s.when.conditions.map((r, i) => {
              const field = fields.find((f) => f.key === r.field),
                inputValue = typeof r.value === 'string' || typeof r.value === 'number' ? r.value : '',
                patch = (next: Rule) =>
                  onChange({
                    ...s,
                    when: {
                      ...s.when!,
                      conditions: s.when!.conditions.map((v, j) => (i === j ? next : v)),
                    },
                  });
              return (
                <div className="workflow-condition-row" key={i}>
                  <label className="field-label">
                    Trường
                    <select
                      value={r.field}
                      onChange={(e) =>
                        patch({
                          field: e.target.value,
                          operator: 'EQ',
                          value: initialValue(fields.find((f) => f.key === e.target.value)),
                        })
                      }
                    >
                      {fields.map((f) => (
                        <option value={f.key} key={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label">
                    So sánh
                    <select
                      value={r.operator}
                      onChange={(e) =>
                        patch({
                          ...r,
                          operator: e.target.value,
                          value:
                            e.target.value === 'IN' ? [initialValue(field)] : initialValue(field),
                        })
                      }
                    >
                      {ops(field).map((k) => (
                        <option value={k} key={k}>
                          {operatorLabels[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!['IS_EMPTY', 'IS_NOT_EMPTY'].includes(r.operator) && (
                    <label className="field-label">
                      {r.operator === 'IN' ? 'Giá trị (mỗi dòng một mục)' : 'Giá trị'}
                      {r.operator === 'IN' ? (
                        <textarea
                          rows={2}
                          value={Array.isArray(r.value) ? r.value.join('\n') : ''}
                          onChange={(e) => patch({ ...r, value: e.target.value.split('\n') })}
                        />
                      ) : field?.type === 'CHECKBOX' ? (
                        <select
                          value={String(r.value)}
                          onChange={(e) => patch({ ...r, value: e.target.value === 'true' })}
                        >
                          <option value="true">Đã xác nhận</option>
                          <option value="false">Chưa xác nhận</option>
                        </select>
                      ) : field?.type === 'SELECT' ? (
                        <select
                          value={inputValue}
                          onChange={(e) => patch({ ...r, value: e.target.value })}
                        >
                          {field.options.map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </select>
                      ) : isMoneyField(field) ? (
                        <MoneyInput
                          value={inputValue}
                          placeholder="Ví dụ: 20.000.000"
                          onValueChange={(value) => patch({ ...r, value })}
                        />
                      ) : (
                        <input
                          type={
                            field?.type === 'NUMBER'
                              ? 'number'
                              : field?.type === 'DATE'
                                ? 'date'
                                : 'text'
                          }
                          step="any"
                          value={inputValue}
                          onChange={(e) =>
                            patch({
                              ...r,
                              value:
                                field?.type === 'NUMBER' && e.target.value !== ''
                                  ? Number(e.target.value)
                                  : e.target.value,
                            })
                          }
                        />
                      )}
                    </label>
                  )}
                  <button
                    className="button icon danger-outline"
                    aria-label={`Xóa điều kiện ${i + 1}`}
                    disabled={s.when!.conditions.length === 1}
                    onClick={() =>
                      onChange({
                        ...s,
                        when: {
                          ...s.when!,
                          conditions: s.when!.conditions.filter((_, j) => j !== i),
                        },
                      })
                    }
                  >
                    <Trash size={18} />
                  </button>
                </div>
              );
            })}
            <button
              className="button"
              disabled={s.when.conditions.length >= 20}
              onClick={() =>
                onChange({
                  ...s,
                  when: {
                    ...s.when!,
                    conditions: [
                      ...s.when!.conditions,
                      {
                        field: fields[0]?.key || '',
                        operator: 'EQ',
                        value: initialValue(fields[0]),
                      },
                    ],
                  },
                })
              }
            >
              <Plus size={17} />
              Thêm điều kiện
            </button>
            <p className="helper">Không thỏa điều kiện: lưu bước bỏ qua, tiếp tục bước sau.</p>
          </>
        )}
      </fieldset>
    </section>
  );
}
