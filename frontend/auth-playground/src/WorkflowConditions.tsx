import { useId, useState } from 'react';
import type { AuthError, WorkflowCondition, WorkflowConditionOperator, WorkflowConditions, WorkflowDetail, WorkflowStep } from './api';
import { Field, Form, OptionField } from './forms';

type FieldOption = WorkflowDetail['templateRevision']['fields'][number];
type Row = { id: number; fieldKey: string; operator: WorkflowConditionOperator; values: string[] };
const operators: Record<WorkflowConditionOperator, string> = {
  EQ: 'Bằng', NE: 'Khác', GT: 'Lớn hơn', GTE: 'Lớn hơn hoặc bằng',
  LT: 'Nhỏ hơn', LTE: 'Nhỏ hơn hoặc bằng', IN: 'Thuộc danh sách', BETWEEN: 'Trong khoảng',
};
const combination = [{ id: 'ALL', name: 'Thỏa tất cả điều kiện' }, { id: 'ANY', name: 'Thỏa ít nhất một điều kiện' }];
const numberFormat = new Intl.NumberFormat('vi-VN');

function operatorsFor(field?: FieldOption): WorkflowConditionOperator[] {
  if (field?.type === 'NUMBER') return ['EQ', 'NE', 'GT', 'GTE', 'LT', 'LTE', 'IN', 'BETWEEN'];
  if (field?.type === 'DATE') return ['EQ', 'NE', 'GT', 'GTE', 'LT', 'LTE', 'IN'];
  if (field?.type === 'CHECKBOX') return ['EQ', 'NE'];
  return ['EQ', 'NE', 'IN'];
}

function displayValue(value: WorkflowCondition['value']): string {
  if (Array.isArray(value)) return value.map(displayValue).join(', ');
  if (typeof value === 'number') return numberFormat.format(value);
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  return value;
}

export function WorkflowConditionSummary({ step, fields }: { step: WorkflowStep; fields: FieldOption[] }) {
  if (!step.conditions) return <p className="wf-meta">Luôn chạy</p>;
  return (
    <>
      <p className="wf-meta">{step.conditionMode === 'ALL' ? 'Thỏa tất cả điều kiện' : 'Thỏa ít nhất một điều kiện'}</p>
      <ul className="wf-approvers">
        {step.conditions.map(({ fieldKey, operator, value }, index) => (
          <li key={index}>{fields.find(({ key }) => key === fieldKey)?.label ?? fieldKey} · {operators[operator]} · {operator === 'BETWEEN' && Array.isArray(value) ? value.map(displayValue).join(' – ') : displayValue(value)}</li>
        ))}
      </ul>
    </>
  );
}

function toCondition(row: Row, field: FieldOption | undefined): WorkflowCondition {
  const parse = (value: string) => {
    if (field?.type === 'NUMBER') return value.trim() ? Number(value) : NaN;
    if (field?.type === 'CHECKBOX') return value === 'true';
    return value;
  };
  return {
    fieldKey: row.fieldKey,
    operator: row.operator,
    value: row.operator === 'IN' || row.operator === 'BETWEEN' ? row.values.map(parse) : parse(row.values[0] ?? ''),
  };
}

export function WorkflowConditionForm({ step, fields, busy, error, onCancel, onSave }: {
  step: WorkflowStep;
  fields: FieldOption[];
  busy: boolean;
  error?: AuthError;
  onCancel: () => void;
  onSave: (data: WorkflowConditions) => Promise<void>;
}) {
  const title = useId();
  const [runMode, setRunMode] = useState(step.conditions ? 'conditional' : 'always');
  const [conditionMode, setConditionMode] = useState(step.conditionMode);
  const [rows, setRows] = useState<Row[]>(() => step.conditions?.map((condition, index) => ({
    id: index + 1, fieldKey: condition.fieldKey, operator: condition.operator,
    values: (Array.isArray(condition.value) ? condition.value : [condition.value]).map(String),
  })) ?? [{ id: 1, fieldKey: '', operator: 'EQ', values: [] }]);
  const [nextId, setNextId] = useState(rows.length + 1);

  function changeRow(id: number, changes: Partial<Omit<Row, 'id'>>) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...changes } : row));
  }

  return (
    <section aria-labelledby={title}>
      <div className="wf-toolbar">
        <h3 id={title}>Điều kiện bước {step.stepIndex}</h3>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Hủy</button>
      </div>
      <Form busy={busy} label="Lưu điều kiện" error={error} onSubmit={() => onSave({
        conditionMode,
        conditions: runMode === 'conditional' ? rows.map((row) => toCondition(row, fields.find(({ key }) => key === row.fieldKey))) : null,
      })}>
        <OptionField name="runMode" label="Khi nào chạy bước" value={runMode} onChange={setRunMode}
          options={[{ id: 'always', name: 'Luôn chạy' }, { id: 'conditional', name: 'Chạy theo điều kiện' }]} />
        {runMode === 'conditional' && (
          <>
            <OptionField name="conditionMode" label="Kết hợp điều kiện" value={conditionMode} options={combination}
              onChange={(value) => setConditionMode(value === 'ANY' ? 'ANY' : 'ALL')} />
            <fieldset className="wf-rules" disabled={busy}>
              <legend>Điều kiện</legend>
              {rows.map((row, index) => {
                const field = fields.find(({ key }) => key === row.fieldKey);
                return (
                  <div className="wf-rule" key={row.id}>
                    <OptionField name={`field-${row.id}`} label={`Trường biểu mẫu ${index + 1}`} value={row.fieldKey}
                      options={fields.map(({ key, label }) => ({ id: key, name: label }))}
                      onChange={(fieldKey) => changeRow(row.id, { fieldKey, operator: 'EQ', values: [] })} />
                    {field && (
                      <>
                        <OptionField name={`operator-${row.id}`} label="Phép so sánh" value={row.operator}
                          options={operatorsFor(field).map((id) => ({ id, name: operators[id] }))}
                          onChange={(operator) => changeRow(row.id, { operator: operator as WorkflowConditionOperator, values: [] })} />
                        <ConditionValueField key={row.fieldKey + row.operator} field={field} row={row}
                          onChange={(values) => changeRow(row.id, { values })} />
                      </>
                    )}
                    {rows.length > 1 && <button type="button" className="secondary" onClick={() =>
                      setRows((current) => current.filter(({ id }) => id !== row.id))
                    }>Bỏ điều kiện {index + 1}</button>}
                  </div>
                );
              })}
              <button type="button" className="secondary" onClick={() => {
                setRows((current) => [...current, { id: nextId, fieldKey: '', operator: 'EQ', values: [] }]);
                setNextId(nextId + 1);
              }}>+ Thêm điều kiện</button>
            </fieldset>
          </>
        )}
      </Form>
    </section>
  );
}

function ConditionValueField({ field, row, onChange }: { field: FieldOption; row: Row; onChange: (values: string[]) => void }) {
  const id = useId();
  const name = `value-${row.id}`;
  if (row.operator === 'BETWEEN') {
    const [min = '', max = ''] = row.values;
    return (
      <div className="provisioning-selects">
        <Field name={name + '-min'} label="Từ" type="number" step="any" value={min}
          onChange={(event) => onChange([event.target.value, max])} />
        <Field name={name + '-max'} label="Đến" type="number" step="any" min={min || undefined} value={max}
          onChange={(event) => onChange([min, event.target.value])} />
      </div>
    );
  }
  if (row.operator === 'IN') {
    if (field.type === 'SELECT') {
      return (
        <div className="field">
          <label htmlFor={id}>Giá trị so sánh</label>
          <select multiple id={id} required value={row.values}
            onChange={(event) => onChange(Array.from(event.currentTarget.selectedOptions, ({ value }) => value))}>
            {field.options.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
      );
    }
    return (
      <div className="field">
        <label htmlFor={id}>Giá trị so sánh (mỗi dòng một giá trị)</label>
        <textarea id={id} required rows={3} defaultValue={row.values.join('\n')}
          onChange={(event) => onChange(event.currentTarget.value.split('\n').map((value) => value.trim()).filter(Boolean))} />
      </div>
    );
  }
  if (field.type === 'SELECT' || field.type === 'CHECKBOX') {
    const options = field.type === 'CHECKBOX'
      ? [{ id: 'true', name: 'Có' }, { id: 'false', name: 'Không' }]
      : field.options.map((value) => ({ id: value, name: value }));
    return <OptionField name={name} label="Giá trị so sánh" value={row.values[0] ?? ''} options={options} onChange={(value) => onChange([value])} />;
  }
  const type = field.type === 'NUMBER' ? 'number' : field.type === 'DATE' ? 'date' : 'text';
  return <Field name={name} label="Giá trị so sánh" type={type} step={type === 'number' ? 'any' : undefined}
    value={row.values[0] ?? ''} onChange={(event) => onChange([event.target.value])} />;
}
