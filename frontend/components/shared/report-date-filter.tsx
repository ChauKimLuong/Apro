'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { TbCalendar } from 'react-icons/tb';
import { DatePicker } from './date-picker';
import './report-date-filter.css';

const dayMs = 86_400_000;
const vietnamOffset = 7 * 3_600_000;
const presets = [
  { days: 1, label: 'Hôm nay' },
  { days: 7, label: '7 ngày' },
  { days: 30, label: '30 ngày' },
  { days: 90, label: '90 ngày' },
] as const;

type DateRange = { from: string; to: string };
export type ReportPeriod = DateRange & { preset: (typeof presets)[number]['days'] | 'custom' | 'all' };

export function vietnamToday() {
  return new Date(Date.now() + vietnamOffset).toISOString().slice(0, 10);
}

export function offsetReportDate(date: string, days: number) {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
}

export function reportDayCount({ from, to }: DateRange) {
  return (Date.parse(to) - Date.parse(from)) / dayMs + 1;
}

export function vietnamDayStart(date: string, offset = 0) {
  return new Date(Date.parse(`${date}T00:00:00+07:00`) + offset * dayMs).toISOString();
}

export function recentReportPeriod(preset: (typeof presets)[number]['days'] = 30): ReportPeriod {
  const to = vietnamToday();
  return { preset, from: offsetReportDate(to, 1 - preset), to };
}

const displayDate = (date: string) => date.split('-').reverse().join('/');

export function ReportDateFilter({
  period,
  onChange,
  allowAll = false,
  maxDays,
  disabled,
  actions,
}: {
  period: ReportPeriod;
  onChange: (period: ReportPeriod) => void;
  allowAll?: boolean;
  maxDays?: number;
  disabled?: boolean;
  actions?: ReactNode;
}) {
  const id = useId();
  const customButton = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<DateRange | null>(null);
  const [error, setError] = useState('');

  function closeCustom() {
    setDraft(null);
    setError('');
  }

  function select(next: ReportPeriod) {
    closeCustom();
    onChange(next);
  }

  return (
    <div className="report-date-filter">
      <div className="report-date-controls">
        <div className="report-date-presets" role="group" aria-label="Kỳ báo cáo">
          {presets.map(({ days, label }) => (
            <button
              key={days}
              type="button"
              aria-pressed={period.preset === days}
              disabled={disabled}
              onClick={() => select(recentReportPeriod(days))}
            >
              {label}
            </button>
          ))}
          {allowAll && (
            <button
              type="button"
              aria-pressed={period.preset === 'all'}
              disabled={disabled}
              onClick={() => select({ preset: 'all', from: '', to: '' })}
            >
              Toàn bộ
            </button>
          )}
        </div>
        <button
          ref={customButton}
          type="button"
          className="button report-date-custom"
          aria-expanded={draft !== null}
          aria-controls={`${id}-custom`}
          data-selected={period.preset === 'custom'}
          disabled={disabled}
          onClick={() => {
            if (draft) closeCustom();
            else {
              const { from, to } = period.preset === 'all' ? recentReportPeriod() : period;
              setDraft({ from, to });
            }
          }}
        >
          <TbCalendar size={16} aria-hidden="true" /> Tùy chỉnh
        </button>
        <span className="report-date-caption" role="status">
          {period.preset === 'all'
            ? 'Toàn bộ thời gian'
            : `${displayDate(period.from)} – ${displayDate(period.to)}`}
        </span>
        {actions}
      </div>
      <div id={`${id}-custom`} className="report-date-editor-slot" hidden={!draft}>
        {draft && (
          <form
            className="report-date-editor"
            aria-label="Khoảng ngày tùy chỉnh"
            onSubmit={(event) => {
              event.preventDefault();
              if (!draft.from || !draft.to) return setError('Chọn đủ ngày bắt đầu và ngày kết thúc.');
              if (draft.to < draft.from) return setError('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
              if (maxDays && reportDayCount(draft) > maxDays) {
                return setError(`Khoảng báo cáo tối đa ${maxDays} ngày.`);
              }
              select({ ...draft, preset: 'custom' });
              customButton.current?.focus();
            }}
          >
            {(['from', 'to'] as const).map((key) => (
              <div className="report-date-field" key={key}>
                <label htmlFor={`${id}-${key}`}>{key === 'from' ? 'Từ ngày' : 'Đến ngày'}</label>
                <DatePicker
                  id={`${id}-${key}`}
                  value={draft[key]}
                  onChange={(value) => {
                    setDraft({ ...draft, [key]: value });
                    setError('');
                  }}
                  invalid={Boolean(error)}
                  describedBy={error ? `${id}-error` : undefined}
                />
              </div>
            ))}
            <button type="submit" className="button primary" disabled={disabled}>Áp dụng</button>
            {error && <p id={`${id}-error`} className="report-date-error" role="alert">{error}</p>}
          </form>
        )}
      </div>
    </div>
  );
}
