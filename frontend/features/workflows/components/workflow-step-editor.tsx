'use client';
import { useState } from 'react';
import { AssignmentPicker } from '@/features/people/components/assignment-picker';
import { MoneyInput } from '@/components/shared/money-input';
import type { Field } from '@/features/forms/types';
import { isMoneyField } from '@/lib/format/money-input';
import { selectorLabels, operatorLabels, ops, initialValue } from '../lib/workflow-editor';
import type { Selector, Rule, Step, WorkflowDirectory } from '../types';
import {
  TbArrowDown as ArrowDown,
  TbArrowUp as ArrowUp,
  TbTrash as Trash,
  TbPlus as Plus,
} from 'react-icons/tb';

function Duration({label,minutes,max,onChange}:{label:string;minutes:number;max:number;onChange:(minutes:number)=>void}) {
  const [unit,setUnit]=useState(minutes && minutes%60===0 ? 60 : 1);
  return <div className="wf-duration">
    <label className="field-label">{label}
      <input type="number" min={0} max={max/unit} step="any" required value={minutes/unit}
        onChange={e=>onChange(Math.round(Number(e.target.value)*unit))}/>
    </label>
    <select aria-label={'Đơn vị '+label} value={unit} onChange={e=>setUnit(Number(e.target.value))}>
      <option value={1}>Phút</option><option value={60}>Giờ</option><option value={1440}>Ngày</option>
    </select>
  </div>
}
const durationText=(minutes:number)=>minutes%60 ? minutes+' phút' : minutes/60+' giờ';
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
            value={s.name}
            maxLength={120}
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
              disabled={busy}
              onClick={onRemove}
            >
              <Trash size={18} />
            </button>
          </div>
        )}
      </div>
      <fieldset disabled={!edit || busy} className="workflow-fieldset">
        <details className="wf-group" open>
        <summary>Người duyệt · {s.assignees.length} quy tắc</summary>
        <label className="field-label">
          Cách kết hợp quyết định
          <select value={s.mode} onChange={(e) => onChange({ ...s, mode: e.target.value })}>
            <option value="ALL">Tất cả đồng ý</option>
            <option value="ANY">Một người đồng ý</option>
          </select>
        </label>
        <p className="helper">
          {s.mode === 'ALL'
            ? 'Một người từ chối sẽ dừng quy trình.'
            : 'Chỉ từ chối khi tất cả đều từ chối; nhiệm vụ dư được hủy khi đã có một đồng ý.'}{' '}
          Trả bổ sung sẽ dừng vòng xử lý hiện tại.
        </p>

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
              {x.type === 'DIRECT_MANAGER' && (
                <details open={!!x.fallbackAssignmentId}>
                  <summary>Người duyệt dự phòng · {x.fallbackAssignmentId ? 'Đã chọn' : 'Chưa đặt'}</summary>
                  <p className="helper">Chỉ áp dụng khi quản lý trực tiếp không thể duyệt. Người dự phòng phải có quyền duyệt trong đơn vị của người gửi và không được tự duyệt.</p>
                  <AssignmentPicker label="Phân công dự phòng" items={dir.assignments}
                    value={x.fallbackAssignmentId || ''} placeholder="Không dùng dự phòng"
                    onChange={value => patch({ ...x, fallbackAssignmentId: value || undefined })} />
                </details>
              )}
              {x.type === 'ASSIGNMENT' && <AssignmentPicker label="Nhân sự / phân công" items={dir.assignments}
                value={x.assignmentId || ''} onChange={assignmentId=>patch({...x,assignmentId})}/>}
              {['POSITION','ROLE'].includes(x.type) && <label className="field-label">
                {x.type==='POSITION'?'Chức danh':'Vai trò'}
                <select value={x.positionId || x.roleId || ''} onChange={e=>patch(
                  x.type==='POSITION'?{type:x.type,positionId:e.target.value}:{type:x.type,roleId:e.target.value}
                )}>
                  <option value="">Chọn…</option>
                  {(x.type==='POSITION'?dir.positions:dir.roles).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>}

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
        </details>
        <details className="wf-group">
          <summary>Thời hạn · {s.sla ? durationText(s.sla.minutes) : 'Chưa đặt'}</summary>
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
              <Duration label="Hạn xử lý" minutes={s.sla.minutes} max={43200}
                onChange={minutes=>onChange({...s,sla:{...s.sla!,minutes}})}/>
              <Duration label="Nhắc trước hạn" minutes={s.sla.remindBeforeMinutes} max={s.sla.minutes}
                onChange={remindBeforeMinutes=>onChange({...s,sla:{...s.sla!,remindBeforeMinutes}})}/>
              <AssignmentPicker label="Người nhận khi quá hạn" items={dir.assignments} placeholder="Chỉ nhắc và ghi nhận quá hạn"
                value={s.sla.escalationAssignmentId ?? ''} onChange={id=>onChange({...s,sla:{...s.sla!,escalationAssignmentId:id || undefined}})}/>
            </div>
          )}
          <p className="helper">
            Hạn tính từ khi bước bắt đầu, theo thời gian liên tục. Chuyển cấp vẫn cần người nhận có
            quyền và độc lập với người gửi.
          </p>
        </div>
        </details>
        <details className="wf-group">
        <summary>Điều kiện · {s.when ? s.when.conditions.length + ' điều kiện' : 'Luôn chạy'}</summary>
        <div className="workflow-condition-heading">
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
              const renderConditionInput = () => {
                if (r.operator === 'IN') {
                  return (
                    <textarea
                      rows={2}
                      value={Array.isArray(r.value) ? r.value.join('\n') : ''}
                      onChange={(e) => patch({ ...r, value: e.target.value.split('\n') })}
                    />
                  );
                }
                if (field?.type === 'CHECKBOX') {
                  return (
                    <select
                      value={String(r.value)}
                      onChange={(e) => patch({ ...r, value: e.target.value === 'true' })}
                    >
                      <option value="true">Đã xác nhận</option>
                      <option value="false">Chưa xác nhận</option>
                    </select>
                  );
                }
                if (field?.type === 'SELECT') {
                  return (
                    <select
                      value={inputValue}
                      onChange={(e) => patch({ ...r, value: e.target.value })}
                    >
                      {field.options.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  );
                }
                if (isMoneyField(field)) {
                  return (
                    <MoneyInput
                      value={inputValue}
                      placeholder="Ví dụ: 20.000.000"
                      onValueChange={(value) => patch({ ...r, value })}
                    />
                  );
                }
                return (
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
                );
              };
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
                      {renderConditionInput()}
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
        </details>
      </fieldset>
    </section>
  );
}
