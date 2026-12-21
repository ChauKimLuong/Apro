'use client';

import { MoneyInput } from '@/components/shared/money-input';
import { DatePicker } from '@/components/shared/date-picker';

import { Field } from '@/features/forms/types';

import { isMoneyField } from '@/lib/format/money-input';
import { TableInput } from './table-input';

export function FormInputs({
  fields,
  values,
  onChange,
  errors = {},
}: {
  fields: Field[];
  values: Record<string, any>;
  onChange: (key: string, value: any) => void;
  errors?: Record<string, string>;
}) {
  return (
    <div className="form-fields">
      {fields.map((f) =>
        f.type === 'TABLE' ? (
          <TableInput
            key={f.key}
            field={f}
            value={values[f.key]}
            onChange={(rows) => onChange(f.key, rows)}
            error={errors[f.key]}
          />
        ) : f.type === 'SECTION' ? (
          <h3 className="form-section" key={f.key}>
            {f.label}
          </h3>
        ) : (
          <div
            className={'input-group ' + (f.full_width || f.type === 'TEXTAREA' ? 'span-2' : '')}
            key={f.key}
          >
            {f.type !== 'CHECKBOX' && (
              <label htmlFor={'field-' + f.key}>
                {f.label}
                {f.is_required && <span className="required"> *</span>}
              </label>
            )}
            {f.type === 'TEXTAREA' ? (
              <textarea
                id={'field-' + f.key}
                value={values[f.key] ?? ''}
                maxLength={5000}
                rows={4}
                aria-invalid={!!errors[f.key]}
                aria-describedby={errors[f.key] ? 'error-' + f.key : undefined}
                onChange={(e) => onChange(f.key, e.target.value)}
              />
            ) : f.type === 'SELECT' ? (
              <select
                id={'field-' + f.key}
                value={values[f.key] ?? ''}
                aria-invalid={!!errors[f.key]}
                aria-describedby={errors[f.key] ? 'error-' + f.key : undefined}
                onChange={(e) => onChange(f.key, e.target.value)}
              >
                <option value="">Chọn {f.label.toLowerCase()}</option>
                {f.options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : f.type === 'CHECKBOX' ? (
              <label className="checkbox-label">
                <input
                  id={'field-' + f.key}
                  type="checkbox"
                  checked={values[f.key] === true}
                  aria-invalid={!!errors[f.key]}
                  aria-describedby={errors[f.key] ? 'error-' + f.key : undefined}
                  onChange={(e) => onChange(f.key, e.target.checked)}
                />
                <span>
                  {f.label}
                  {f.is_required && <span className="required"> *</span>}
                </span>
              </label>
            ) : f.type === 'DATE' ? (
              <DatePicker
                id={'field-' + f.key}
                value={typeof values[f.key] === 'string' ? values[f.key] : ''}
                invalid={!!errors[f.key]}
                describedBy={errors[f.key] ? 'error-' + f.key : undefined}
                onChange={(value) => onChange(f.key, value)}
              />
            ) : isMoneyField(f) ? (
              <MoneyInput
                id={'field-' + f.key}
                value={values[f.key] ?? ''}
                aria-invalid={!!errors[f.key]}
                aria-describedby={errors[f.key] ? 'error-' + f.key : undefined}
                placeholder="Ví dụ: 20.000.000"
                onValueChange={(value) => onChange(f.key, value)}
              />
            ) : (
              <input
                id={'field-' + f.key}
                type={f.type === 'NUMBER' ? 'number' : 'text'}
                step={f.type === 'NUMBER' ? 'any' : undefined}
                min={f.min}
                max={f.max}
                maxLength={500}
                value={values[f.key] ?? ''}
                aria-invalid={!!errors[f.key]}
                aria-describedby={errors[f.key] ? 'error-' + f.key : undefined}
                onChange={(e) =>
                  onChange(
                    f.key,
                    f.type === 'NUMBER' && e.target.value !== ''
                      ? Number(e.target.value)
                      : e.target.value,
                  )
                }
              />
            )}{' '}
            {errors[f.key] && (
              <span className="field-error" id={'error-' + f.key}>
                {errors[f.key]}
              </span>
            )}
          </div>
        ),
      )}
    </div>
  );
}
