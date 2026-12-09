'use client';

import type { Field } from '../types';
import '@/features/documents/components/documents.css';

export function TableInput({
  field,
  value,
  onChange,
  error,
}: {
  field: Field;
  value: unknown;
  onChange: (rows: Record<string, unknown>[]) => void;
  error?: string;
}) {
  const rows: Record<string, unknown>[] = Array.isArray(value) ? value : [];
  const columns = field.columns ?? [];
  return (
    <div
      className="input-group document-table-editor"
      id={`field-${field.key}`}
      tabIndex={-1}
      role="group"
      aria-labelledby={`label-${field.key}`}
      aria-describedby={error ? `error-${field.key}` : undefined}
    >
      <b id={`label-${field.key}`}>
        {field.label}
        {field.is_required && <span className="required"> *</span>}
      </b>
      <div className="document-table-input-scroll">
        <table className="document-table-input">
          <thead>
            <tr>
              {columns.map((column) => (
                <th scope="col" key={column.key}>
                  {column.label}
                </th>
              ))}
              <th scope="col">
                <span className="sr-only">Thao tác</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {columns.map((column) => (
                  <td key={column.key}>
                    <input
                      type={
                        column.type === 'NUMBER'
                          ? 'number'
                          : column.type === 'DATE'
                            ? 'date'
                            : 'text'
                      }
                      step={column.type === 'NUMBER' ? 'any' : undefined}
                      maxLength={500}
                      aria-label={`${field.label}, dòng ${index + 1}, ${column.label}`}
                      aria-invalid={!!error}
                      value={
                        typeof row[column.key] === 'string' || typeof row[column.key] === 'number'
                          ? (row[column.key] as string | number)
                          : ''
                      }
                      onChange={(e) =>
                        onChange(
                          rows.map((item, i) =>
                            i === index
                              ? {
                                  ...item,
                                  [column.key]:
                                    column.type === 'NUMBER' && e.target.value !== ''
                                      ? Number(e.target.value)
                                      : e.target.value,
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    className="icon-button danger-text"
                    aria-label={`Xóa dòng ${index + 1} của ${field.label}`}
                    onClick={() => onChange(rows.filter((_, i) => i !== index))}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <button
          type="button"
          className="button"
          disabled={rows.length >= 100}
          onClick={() => onChange([...rows, {}])}
        >
          + Thêm dòng
        </button>
        <span className="document-table-count">{rows.length} / 100 dòng</span>
      </div>
      {error && (
        <span className="field-error" id={`error-${field.key}`}>
          {error}
        </span>
      )}
    </div>
  );
}
