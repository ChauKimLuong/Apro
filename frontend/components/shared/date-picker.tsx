'use client';

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { TbCalendar, TbChevronLeft, TbChevronRight, TbClockHour4 } from 'react-icons/tb';
import './date-picker.css';

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const accessibleDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full' });
const timeOptions = Array.from({ length: 96 }, (_, index) => {
  const hour = String(Math.floor(index / 4)).padStart(2, '0');
  const minute = String((index % 4) * 15).padStart(2, '0');
  return `${hour}:${minute}`;
});

function availableTimes(min: string, selected: string) {
  const options = new Set(timeOptions.filter((time) => time > min));
  if (selected > min) options.add(selected);
  if (min && min < '23:59') {
    const [hour, minute] = min.split(':').map(Number);
    const next = hour * 60 + minute + 1;
    options.add(
      String(Math.floor(next / 60)).padStart(2, '0') + ':' + String(next % 60).padStart(2, '0'),
    );
  }
  return [...options].sort((a, b) => a.localeCompare(b));
}

function civilDate(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setFullYear(year, month, day);
  date.setHours(0, 0, 0, 0);
  return date;
}

function dateKey(date: Date) {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function readDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = civilDate(year, month - 1, day);
  return dateKey(date) === value ? date : null;
}

function usePickerPopover(open: boolean, alignEnd = false) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const popup = popover.current;
    const button = trigger.current;
    if (!open || !popup || !button) return;

    function position() {
      if (!popup || !button) return;
      const anchor = button.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;
      const gap = 8;
      const height = popup.offsetHeight;
      const below = viewportHeight - anchor.bottom;
      const top =
        below < height + gap * 2 && anchor.top > below
          ? anchor.top - height - gap
          : anchor.bottom + gap;
      const left = alignEnd ? anchor.right - popup.offsetWidth : anchor.left;
      popup.style.left = `${Math.max(gap, Math.min(left, viewportWidth - popup.offsetWidth - gap))}px`;
      popup.style.top = `${Math.max(gap, Math.min(top, viewportHeight - height - gap))}px`;
    }

    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || !popup?.matches(':popover-open')) return;
      event.preventDefault();
      event.stopPropagation();
      popup.hidePopover();
      button?.focus({ preventScroll: true });
    }

    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    document.addEventListener('keydown', closeOnEscape, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      document.removeEventListener('keydown', closeOnEscape, true);
    };
  }, [alignEnd, open]);

  return { trigger, popover };
}

export function DatePicker({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  triggerLabel,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
  triggerLabel?: string;
}) {
  const popupId = useId();
  const activeDay = useRef<HTMLButtonElement>(null);
  const shouldFocus = useRef(false);
  const selected = readDate(value);
  const [open, setOpen] = useState(false);
  const { trigger, popover: calendar } = usePickerPopover(open);
  const [cursor, setCursor] = useState(() => selected ?? new Date());
  const year = cursor.getFullYear(),
    month = cursor.getMonth();
  const first = civilDate(year, month, 1);
  const lastDay = civilDate(year, month + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const today = dateKey(new Date());

  useLayoutEffect(() => {
    if (open && shouldFocus.current) {
      shouldFocus.current = false;
      activeDay.current?.focus({ preventScroll: true });
    }
  }, [open, cursor]);

  function monthAt(delta: number) {
    const target = civilDate(year, month + delta, 1);
    const day = Math.min(
      cursor.getDate(),
      civilDate(target.getFullYear(), target.getMonth() + 1, 0).getDate(),
    );
    return civilDate(target.getFullYear(), target.getMonth(), day);
  }

  function move(next: Date, focus = false) {
    if (next.getFullYear() < 1 || next.getFullYear() > 9999) return;
    shouldFocus.current = focus;
    setCursor(next);
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    const weekDay = (cursor.getDay() + 6) % 7;
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -weekDay,
      End: 6 - weekDay,
    };
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      move(monthAt((event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1)), true);
    } else if (Object.hasOwn(offsets, event.key)) {
      event.preventDefault();
      move(civilDate(year, month, cursor.getDate() + offsets[event.key]), true);
    }
  }

  function pick(next: string) {
    onChange(next);
    calendar.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        className={triggerLabel ? 'date-picker-trigger date-picker-icon-trigger' : 'date-picker-trigger'}
        aria-label={triggerLabel}
        popoverTarget={popupId}
        aria-expanded={open}
        aria-controls={popupId}
        aria-invalid={invalid}
        aria-describedby={describedBy}
      >
        {!triggerLabel && (
          <span className={!selected ? 'date-picker-placeholder' : undefined}>
            {selected ? dateKey(selected).split('-').reverse().join('/') : 'Chọn ngày'}
          </span>
        )}
        <TbCalendar size={18} aria-hidden="true" />
      </button>
      <div
        id={popupId}
        ref={calendar}
        popover="auto"
        className="date-picker-calendar"
        role="group"
        aria-label="Lịch chọn ngày"
        onToggle={(event) => {
          const shown = event.newState === 'open';
          if (shown) {
            shouldFocus.current = true;
            setCursor(readDate(value) ?? new Date());
          }
          setOpen(shown);
        }}
      >
        <div className="date-picker-header">
          <strong aria-live="polite">
            Tháng {month + 1}, {year}
          </strong>
          <button
            type="button"
            className="icon-button"
            aria-label="Tháng trước"
            disabled={year === 1 && month === 0}
            onClick={() => move(monthAt(-1))}
          >
            <TbChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Tháng sau"
            disabled={year === 9999 && month === 11}
            onClick={() => move(monthAt(1))}
          >
            <TbChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="date-picker-week" aria-hidden="true">
          {weekdays.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="date-picker-days" role="group" aria-label="Ngày trong tháng">
          {Array.from({ length: 42 }, (_, index) => {
            const day = index - offset + 1;
            if (day < 1 || day > lastDay) return <span key={index} aria-hidden="true" />;
            const date = civilDate(year, month, day),
              key = dateKey(date),
              active = day === cursor.getDate();
            return (
              <button
                key={index}
                ref={active ? activeDay : undefined}
                type="button"
                tabIndex={active ? 0 : -1}
                aria-label={accessibleDate.format(date)}
                aria-current={key === today ? 'date' : undefined}
                aria-pressed={value === key}
                onKeyDown={navigate}
                onClick={() => pick(key)}
              >
                {day}
              </button>
            );
          })}
        </div>
        <div className="date-picker-actions">
          <button type="button" className="text-link" disabled={!selected} onClick={() => pick('')}>
            Xóa ngày
          </button>
          <button type="button" className="text-link" onClick={() => pick(today)}>
            Hôm nay
          </button>
        </div>
      </div>
    </>
  );
}

export type DateTimeValue = { date: string; time: string };

const dateFormat = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const timeFormat = /^\d{1,2}:\d{2}$/;
const partialDateFormat = /^(?:\d{0,2}|\d{1,2}\/\d{0,2}|\d{1,2}\/\d{1,2}\/\d{0,4})$/;
const partialTimeFormat = /^(?:\d{0,2}|\d{1,2}:\d{0,2})$/;

function parseDateInput(value: string) {
  const match = dateFormat.exec(value.trim());
  if (!match) return '';
  const [, day, month, year] = match;
  const key = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return readDate(key) ? key : '';
}

function parseTimeInput(value: string) {
  const time = value.trim();
  return /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(time) ? time.padStart(5, '0') : '';
}

function dateInputError(value: string, showIncomplete: boolean) {
  const date = value.trim();
  if (!date || parseDateInput(date)) return '';
  if (dateFormat.test(date)) return 'Ngày không tồn tại.';
  return showIncomplete || !partialDateFormat.test(date) ? 'Nhập ngày theo dd/mm/yyyy.' : '';
}

function timeInputError(value: string, showIncomplete: boolean) {
  const time = value.trim();
  if (!time || parseTimeInput(time)) return '';
  if (timeFormat.test(time)) return 'Giờ phải từ 00:00 đến 23:59.';
  return showIncomplete || !partialTimeFormat.test(time) ? 'Nhập giờ theo HH:mm.' : '';
}

function TimePicker({
  id,
  field,
  value,
  min,
  required,
  error,
  onBlur,
  onChange,
}: {
  id: string;
  field: string;
  value: string;
  min: string;
  required?: boolean;
  error: string;
  onBlur: () => void;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActive] = useState(0);
  const { trigger, popover } = usePickerPopover(open, true);
  const list = useRef<HTMLDivElement>(null);
  const activeOption = useRef<HTMLButtonElement>(null);
  const popupId = `${id}-options`;
  const selected = parseTimeInput(value);
  const options = availableTimes(min, selected);
  const active = Math.min(activeIndex, options.length - 1);

  useLayoutEffect(() => {
    const scroll = list.current;
    const option = activeOption.current;
    if (!open || !scroll || !option) return;
    option.focus({ preventScroll: true });
    const visible = scroll.getBoundingClientRect();
    const target = option.getBoundingClientRect();
    if (target.top < visible.top) scroll.scrollTop += target.top - visible.top;
    if (target.bottom > visible.bottom) scroll.scrollTop += target.bottom - visible.bottom;
  }, [active, min, open, selected]);

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 };
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : active + offsets[event.key];
    if (Number.isNaN(next)) return;
    event.preventDefault();
    setActive(Math.max(0, Math.min(next, options.length - 1)));
  }

  return (
    <div className="date-time-time">
      <input
        id={id}
        type="text"
        aria-label={`Giờ ${field}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        value={value}
        required={required}
        placeholder="HH:mm"
        autoComplete="off"
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        ref={trigger}
        type="button"
        className="date-picker-trigger date-picker-icon-trigger"
        aria-label={`Chọn giờ ${field}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popupId}
        popoverTarget={popupId}
      >
        <TbClockHour4 size={18} aria-hidden="true" />
      </button>
      <div
        id={popupId}
        ref={popover}
        popover="auto"
        className="time-picker-popover"
        role="dialog"
        aria-label={`Chọn giờ ${field}`}
        onToggle={(event) => {
          const shown = event.newState === 'open';
          if (shown) {
            const nearest = options.findIndex((time) => time >= (selected || '08:00'));
            setActive(nearest < 0 ? Math.max(0, options.length - 1) : nearest);
          }
          setOpen(shown);
        }}
      >
        {options.length ? (
          <div ref={list} className="time-picker-options" role="listbox" aria-label="Giờ có thể chọn">
            {options.map((time, index) => (
              <button
                key={time}
                ref={index === active ? activeOption : undefined}
                type="button"
                role="option"
                aria-selected={time === selected}
                tabIndex={index === active ? 0 : -1}
                onKeyDown={navigate}
                onClick={() => {
                  onChange(time);
                  popover.current?.hidePopover();
                  trigger.current?.focus({ preventScroll: true });
                }}
              >
                {time}
              </button>
            ))}
          </div>
        ) : (
          <p className="time-picker-empty">Không còn giờ phù hợp trong ngày.</p>
        )}
      </div>
    </div>
  );
}

export function parseLocalDateTime(value: DateTimeValue) {
  const date = parseDateInput(value.date);
  const time = parseTimeInput(value.time);
  return date && time ? new Date(`${date}T${time}`) : null;
}

export function DateTimePicker({
  label,
  value,
  onChange,
  min,
  required,
  showErrors = false,
}: {
  label: string;
  value: DateTimeValue;
  onChange: (value: DateTimeValue) => void;
  min?: DateTimeValue;
  required?: boolean;
  showErrors?: boolean;
}) {
  const id = useId();
  const [dateBlurred, setDateBlurred] = useState(false);
  const [timeBlurred, setTimeBlurred] = useState(false);
  const date = parseDateInput(value.date);
  const minTime = min && date && date === parseDateInput(min.date) ? parseTimeInput(min.time) : '';
  const field = label.toLocaleLowerCase('vi');
  const dateError = showErrors && required && !value.date.trim()
    ? 'Nhập ngày.'
    : dateInputError(value.date, showErrors || dateBlurred);
  const timeError = showErrors && required && !value.time.trim()
    ? 'Nhập giờ.'
    : timeInputError(value.time, showErrors || timeBlurred);

  return (
    <div className="field-label" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`}>
        {label}
        {required ? ' *' : ''}
      </span>
      <div className="date-time-controls">
        <div>
          <label htmlFor={`${id}-date`}>Ngày</label>
          <div className="date-time-date">
            <input
              id={`${id}-date`}
              type="text"
              aria-label={`Ngày ${field}`}
              aria-invalid={dateError ? true : undefined}
              aria-describedby={dateError ? `${id}-date-error` : undefined}
              value={value.date}
              required={required}
              placeholder="dd/mm/yyyy"
              autoComplete="off"
              onBlur={() => setDateBlurred(true)}
              onChange={(event) => onChange({ ...value, date: event.target.value })}
            />
            <DatePicker
              id={`${id}-picker`}
              value={date}
              triggerLabel={`Chọn ngày ${field}`}
              onChange={(next) => onChange({ ...value, date: next.split('-').reverse().join('/') })}
            />
          </div>
          <p id={`${id}-date-error`} className="date-time-error" aria-live="polite">
            {dateError}
          </p>
        </div>
        <div>
          <label htmlFor={`${id}-time`}>Giờ</label>
          <TimePicker
            id={`${id}-time`}
            field={field}
            value={value.time}
            min={minTime}
            required={required}
            error={timeError}
            onBlur={() => setTimeBlurred(true)}
            onChange={(time) => onChange({ ...value, time })}
          />
          <p id={`${id}-time-error`} className="date-time-error" aria-live="polite">
            {timeError}
          </p>
        </div>
      </div>
    </div>
  );
}
