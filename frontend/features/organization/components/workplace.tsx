'use client';

import './workplace.css';
import { useMemo, useState, type FormEvent } from 'react';
import {
  TbAlertTriangle,
  TbArrowRight,
  TbCalendar,
  TbCalendarEvent,
  TbClock,
  TbDatabase,
  TbFileCheck,
  TbPlus,
  TbRotate,
  TbSearch,
  TbSparkles,
  TbTrash,
} from 'react-icons/tb';
import { DatePicker } from '@/components/shared/date-picker';
import { ErrorBox, Loading } from '@/components/shared';
import { HelpPopover } from '@/components/shared/help-popover';
import { useAction } from '@/components/shared/use-action';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { normalizeSearchText } from '@/lib/format/search-text';

type Schedule = {
  holidays: string[];
  makeup: string[];
  business: boolean;
  start: number;
  end: number;
};

type StoragePolicy = { quota: number; retention: number };
type Policy = Schedule & StoragePolicy;
type ExceptionKind = 'holidays' | 'makeup';
type ExceptionFilter = 'all' | ExceptionKind;
type UnitUsage = {
  id: string;
  name: string;
  files: number;
  bytes: number;
  savedBytes: number;
  review: number;
};

const exceptionLabels: Record<ExceptionKind, string> = {
  holidays: 'Ngày nghỉ',
  makeup: 'Làm bù',
};
const bytesPerMiB = 1024 * 1024;
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const weekdayFormat = new Intl.DateTimeFormat('vi-VN', { weekday: 'long' });
const startHours = Array.from({ length: 24 }, (_, hour) => hour);
const endHours = Array.from({ length: 24 }, (_, index) => index + 1);

function fileSize(bytes: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return numberFormat.format(bytes) + ' ' + units[i];
}

const formatHour = (hour: number) => String(hour).padStart(2, '0') + ':00';
const formatDay = (day: string) => day.split('-').reverse().join('/');

function formatWeekday(day: string) {
  const [year, month, date] = day.split('-').map(Number);
  if (!year || !month || !date) return '';
  const value = weekdayFormat.format(new Date(year, month - 1, date));
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function sameList(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((value, index) => value === sortedB[index]);
}

function SchedulePanel({
  policy,
  save,
}: {
  policy: Schedule;
  save: (input: Schedule) => Promise<void>;
}) {
  const action = useAction();
  const [draft, setDraft] = useState<Schedule | null>(null);
  const [day, setDay] = useState('');
  const [kind, setKind] = useState<ExceptionKind>('holidays');
  const [filter, setFilter] = useState<ExceptionFilter>('all');
  const [dateError, setDateError] = useState('');
  const [hoursError, setHoursError] = useState('');

  const current = draft ?? policy;
  const { holidays, makeup } = current;
  const isDirty = Boolean(
    draft &&
      (draft.start !== policy.start ||
        draft.end !== policy.end ||
        draft.business !== policy.business ||
        !sameList(draft.holidays, policy.holidays) ||
        !sameList(draft.makeup, policy.makeup)),
  );

  const exceptions = useMemo(
    () =>
      [
        ...holidays.map((date) => ({ date, group: 'holidays' as const })),
        ...makeup.map((date) => ({ date, group: 'makeup' as const })),
      ].sort((a, b) => a.date.localeCompare(b.date)),
    [holidays, makeup],
  );

  const visibleExceptions = useMemo(
    () => (filter === 'all' ? exceptions : exceptions.filter((item) => item.group === filter)),
    [exceptions, filter],
  );

  const duration = current.end - current.start;

  function updateDraft(patch: Partial<Schedule>) {
    setDraft({ ...current, ...patch });
  }

  function addException() {
    if (!day) return;
    if (holidays.includes(day) || makeup.includes(day)) {
      setDateError('Ngày này đã có trong danh sách.');
      return;
    }
    if (current[kind].length >= 500) {
      setDateError('Tối đa 500 ngày cho mỗi loại.');
      return;
    }
    updateDraft({ [kind]: [...current[kind], day] });
    setDay('');
    setDateError('');
  }

  function removeException(group: ExceptionKind, date: string) {
    updateDraft({ [group]: current[group].filter((value) => value !== date) });
    setDateError('');
  }

  function resetDraft() {
    setDraft(null);
    setDay('');
    setDateError('');
    setHoursError('');
    action.setError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (day) {
      setDateError('Bấm Thêm để đưa ngày đã chọn vào danh sách trước khi lưu.');
      return;
    }
    if (current.start >= current.end) {
      setHoursError('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }
    setHoursError('');
    void action.run(async () => {
      await save(current);
      setDraft(null);
    }, 'Đã lưu lịch làm việc.');
  }

  return (
    <form className="panel cloud-surface workplace-sheet" onSubmit={submit} aria-label="Lịch làm việc">
      <fieldset className="workplace-fieldset" disabled={action.busy}>
        <div className="workplace-schedule-split">
          <div className="workplace-col" aria-labelledby="workplace-hours-title">
            <div className="workplace-section-head">
              <div className="workplace-title-row">
                <span className="workplace-icon">
                  <TbClock size={18} aria-hidden="true" />
                </span>
                <h2 id="workplace-hours-title">Khung giờ làm việc</h2>
                <HelpPopover label="Giải thích khung giờ làm việc">
                  Áp dụng từ Thứ 2 đến Thứ 6 theo giờ Việt Nam (UTC+7). Thay đổi có hiệu lực cho
                  đơn gửi mới và bước phê duyệt mới.
                </HelpPopover>
              </div>
              <span className="workplace-duration-chip">
                <TbCalendar size={14} aria-hidden="true" />
                T2–T6{duration > 0 ? ` · ${duration}h/ngày` : ''}
              </span>
            </div>

            <div className="workplace-time-range">
              <label className="field-label">
                Bắt đầu
                <select
                  name="start"
                  value={current.start}
                  onChange={(event) => {
                    updateDraft({ start: Number(event.target.value) });
                    setHoursError('');
                  }}
                >
                  {startHours.map((hour) => (
                    <option key={hour} value={hour}>
                      {formatHour(hour)}
                    </option>
                  ))}
                </select>
              </label>

              <span className="workplace-time-arrow" aria-hidden="true">
                <TbArrowRight size={16} />
              </span>

              <label className="field-label">
                Kết thúc
                <select
                  name="end"
                  value={current.end}
                  aria-invalid={Boolean(hoursError) || undefined}
                  aria-describedby={hoursError ? 'workplace-hours-error' : undefined}
                  onChange={(event) => {
                    updateDraft({ end: Number(event.target.value) });
                    setHoursError('');
                  }}
                >
                  {endHours.map((hour) => (
                    <option key={hour} value={hour}>
                      {formatHour(hour)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {hoursError && (
              <div id="workplace-hours-error">
                <ErrorBox message={hoursError} />
              </div>
            )}

            <div className="workplace-sla-row" data-checked={current.business}>
              <label className="workplace-sla-check">
                <input
                  type="checkbox"
                  name="business"
                  checked={current.business}
                  onChange={(event) => updateDraft({ business: event.target.checked })}
                />
                <span>Chỉ tính SLA trong giờ làm việc</span>
              </label>
              <HelpPopover label="Giải thích tính SLA theo giờ làm việc">
                Khi bật, thời hạn phê duyệt sẽ tạm dừng ngoài khung giờ làm việc, thứ Bảy, Chủ
                Nhật và các ngày nghỉ lễ.
              </HelpPopover>
            </div>
          </div>

          <div className="workplace-col workplace-col-exceptions" aria-labelledby="workplace-exceptions-title">
            <div className="workplace-section-head">
              <div className="workplace-title-row">
                <span className="workplace-icon">
                  <TbCalendarEvent size={18} aria-hidden="true" />
                </span>
                <h2 id="workplace-exceptions-title">Ngày ngoại lệ</h2>
                <HelpPopover label="Giải thích ngày ngoại lệ">
                  Thêm ngày nghỉ lễ để trừ khỏi ngày làm việc, hoặc ngày cuối tuần làm bù để tính
                  như ngày làm việc bình thường.
                </HelpPopover>
              </div>

              {exceptions.length > 0 && (
                <div className="workplace-filter-pills" role="group" aria-label="Lọc ngày ngoại lệ">
                  {(
                    [
                      ['all', `Tất cả (${exceptions.length})`],
                      ['holidays', `Nghỉ (${holidays.length})`],
                      ['makeup', `Làm bù (${makeup.length})`],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className="workplace-filter-pill"
                      aria-pressed={filter === value}
                      onClick={() => setFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="workplace-exception-bar">
              <div className="workplace-exception-picker">
                <label className="sr-only" htmlFor="workplace-exception-date">
                  Chọn ngày ngoại lệ
                </label>
                <DatePicker
                  id="workplace-exception-date"
                  value={day}
                  invalid={Boolean(dateError)}
                  describedBy={dateError ? 'workplace-date-error' : undefined}
                  onChange={(value) => {
                    setDay(value);
                    setDateError('');
                  }}
                />
              </div>
              <select
                aria-label="Loại ngày ngoại lệ"
                value={kind}
                onChange={(event) => setKind(event.target.value as ExceptionKind)}
              >
                <option value="holidays">Ngày nghỉ</option>
                <option value="makeup">Ngày làm bù</option>
              </select>
              <button className="button" type="button" disabled={!day} onClick={addException}>
                <TbPlus size={16} aria-hidden="true" />
                Thêm
              </button>
            </div>

            {dateError && (
              <div id="workplace-date-error">
                <ErrorBox message={dateError} />
              </div>
            )}

            {visibleExceptions.length > 0 ? (
              <ul className="workplace-exception-list" aria-label="Danh sách ngày ngoại lệ">
                {visibleExceptions.map(({ date, group }) => (
                  <li key={date}>
                    <div className="workplace-exception-date">
                      <time dateTime={date}>{formatDay(date)}</time>
                      <span>{formatWeekday(date)}</span>
                    </div>
                    <span className="workplace-pill" data-kind={group}>
                      {exceptionLabels[group]}
                    </span>
                    <button
                      className="icon-button"
                      type="button"
                      aria-label={`Bỏ ${exceptionLabels[group].toLowerCase()} ${formatDay(date)}`}
                      onClick={() => removeException(group, date)}
                    >
                      <TbTrash size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="workplace-empty">
                {exceptions.length === 0 ? 'Chưa có ngày ngoại lệ.' : 'Không có ngày thuộc mục này.'}
              </p>
            )}
          </div>
        </div>

        <ErrorBox message={action.error} />

        <div className="workplace-sheet-footer">
          <div className="workplace-footer-status">
            {isDirty && <span className="workplace-dirty-dot">Chưa lưu thay đổi</span>}
          </div>
          <div className="workplace-actions">
            {isDirty && (
              <button className="button" type="button" onClick={resetDraft}>
                <TbRotate size={16} aria-hidden="true" />
                Hoàn tác
              </button>
            )}
            <button className="button primary" type="submit" disabled={!isDirty && !day}>
              {action.busy ? 'Đang lưu…' : 'Lưu lịch làm việc'}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}

function StoragePanel({
  policy,
  save,
}: {
  policy: StoragePolicy;
  save: (input: StoragePolicy) => Promise<void>;
}) {
  const usage = useResource<UnitUsage[]>('profile/storage');
  const action = useAction();
  const [draft, setDraft] = useState<{ quota: string; retention: string } | null>(null);
  const [search, setSearch] = useState('');

  const quotaValue = draft ? draft.quota : String(policy.quota);
  const retentionValue = draft ? draft.retention : String(policy.retention);
  const isDirty = Boolean(
    draft &&
      (Number(draft.quota) !== policy.quota || Number(draft.retention) !== policy.retention),
  );

  const limit = policy.quota * bytesPerMiB;

  const summary = useMemo(() => {
    const units = usage.data ?? [];
    let totalBytes = 0;
    let totalSaved = 0;
    let totalFiles = 0;
    let totalReview = 0;
    let nearOrOver = 0;
    for (const unit of units) {
      totalBytes += unit.bytes;
      totalSaved += unit.savedBytes ?? 0;
      totalFiles += unit.files;
      totalReview += unit.review;
      if (limit > 0 && unit.bytes / limit >= 0.8) nearOrOver++;
    }
    return { totalBytes, totalSaved, totalFiles, totalReview, nearOrOver };
  }, [usage.data, limit]);

  const filteredUnits = useMemo(() => {
    const units = usage.data ?? [];
    const query = normalizeSearchText(search.trim());
    if (!query) return units;
    return units.filter((unit) => normalizeSearchText(unit.name).includes(query));
  }, [usage.data, search]);

  function resetDraft() {
    setDraft(null);
    action.setError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const quota = Number(quotaValue);
    const retention = Number(retentionValue);
    void action.run(async () => {
      await save({ quota, retention });
      setDraft(null);
      usage.reload();
    }, 'Đã lưu chính sách lưu trữ.');
  }

  return (
    <div className="workplace-storage-shell">
      <div className="workplace-metrics" aria-label="Tổng quan lưu trữ">
        <article className="panel cloud-surface workplace-metric-card">
          <span className="workplace-icon">
            <TbDatabase size={18} aria-hidden="true" />
          </span>
          <div>
            <span>Đã dùng</span>
            <strong>{usage.initialLoading ? '…' : fileSize(summary.totalBytes)}</strong>
            <small>{numberFormat.format(summary.totalFiles)} tệp</small>
          </div>
        </article>

        <article className="panel cloud-surface workplace-metric-card">
          <span className="workplace-icon">
            <TbSparkles size={18} aria-hidden="true" />
          </span>
          <div>
            <span>Tiết kiệm</span>
            <strong>{usage.initialLoading ? '…' : fileSize(summary.totalSaved)}</strong>
            <small>Chống trùng</small>
          </div>
        </article>

        <article
          className="panel cloud-surface workplace-metric-card"
          data-alert={summary.totalReview > 0}
        >
          <span className="workplace-icon">
            <TbFileCheck size={18} aria-hidden="true" />
          </span>
          <div>
            <span>Cần rà soát</span>
            <strong>
              {policy.retention > 0
                ? usage.initialLoading
                  ? '…'
                  : `${numberFormat.format(summary.totalReview)} tệp`
                : 'Đang tắt'}
            </strong>
            <small>
              {policy.retention > 0 ? `> ${numberFormat.format(policy.retention)} ngày` : 'Chưa bật'}
            </small>
          </div>
        </article>

        <article
          className="panel cloud-surface workplace-metric-card"
          data-alert={summary.nearOrOver > 0}
        >
          <span className="workplace-icon">
            <TbAlertTriangle size={18} aria-hidden="true" />
          </span>
          <div>
            <span>Hạn mức / đơn vị</span>
            <strong>
              {policy.quota > 0 ? `${numberFormat.format(policy.quota)} MiB` : 'Không giới hạn'}
            </strong>
            <small>
              {policy.quota > 0
                ? summary.nearOrOver > 0
                  ? `${summary.nearOrOver} đơn vị cảnh báo`
                  : 'Ổn định'
                : 'Mở'}
            </small>
          </div>
        </article>
      </div>

      <section className="panel cloud-surface workplace-sheet" aria-label="Chính sách và dung lượng lưu trữ">
        <form className="workplace-policy-bar" onSubmit={submit}>
          <fieldset className="workplace-policy-fieldset" disabled={action.busy}>
            <div className="workplace-title-row workplace-policy-title">
              <h2>Chính sách</h2>
              <HelpPopover label="Giải thích chính sách lưu trữ">
                Áp dụng cho toàn tổ chức. Hạn mức tính cả tệp trong lịch sử; nhập 0 để không giới
                hạn. Rà soát theo tuổi tệp chỉ đánh dấu để kiểm tra, không tự xóa; nhập 0 để tắt.
              </HelpPopover>
            </div>

            <div className="workplace-policy-inputs">
              <label className="workplace-inline-field">
                <span>Hạn mức (MiB)</span>
                <input
                  name="quota"
                  type="number"
                  min={0}
                  max={10000000}
                  required
                  value={quotaValue}
                  onChange={(event) =>
                    setDraft({ quota: event.target.value, retention: retentionValue })
                  }
                />
              </label>

              <label className="workplace-inline-field">
                <span>Rà soát (ngày)</span>
                <input
                  name="retention"
                  type="number"
                  min={0}
                  max={36500}
                  required
                  value={retentionValue}
                  onChange={(event) =>
                    setDraft({ quota: quotaValue, retention: event.target.value })
                  }
                />
              </label>
            </div>

            <div className="workplace-actions workplace-policy-actions">
              {isDirty && (
                <button className="button" type="button" onClick={resetDraft}>
                  <TbRotate size={16} aria-hidden="true" />
                  Hoàn tác
                </button>
              )}
              <button className="button primary" type="submit" disabled={!isDirty}>
                {action.busy ? 'Đang lưu…' : 'Lưu chính sách'}
              </button>
            </div>
          </fieldset>
          <ErrorBox message={action.error} />
        </form>

        <div className="workplace-usage-section">
          <div className="workplace-usage-head">
            <div className="workplace-title-row">
              <h2 id="workplace-usage-title">Dung lượng theo đơn vị</h2>
              <HelpPopover label="Giải thích bảng dung lượng">
                Dung lượng tiết kiệm nhờ lưu nội dung trùng một lần được tính riêng trong từng đơn
                vị.
              </HelpPopover>
            </div>

            {(usage.data?.length ?? 0) > 0 && (
              <label className="workplace-usage-search">
                <TbSearch size={15} aria-hidden="true" />
                <span className="sr-only">Tìm đơn vị</span>
                <input
                  type="search"
                  placeholder="Tìm đơn vị…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
            )}
          </div>

          <ErrorBox message={usage.error} />
          {usage.initialLoading ? (
            <Loading />
          ) : (
            usage.data && (
              <div
                className="workplace-usage-scroll"
                role="region"
                aria-labelledby="workplace-usage-title"
                aria-busy={usage.loading}
                tabIndex={0}
              >
                <table aria-labelledby="workplace-usage-title">
                  <thead>
                    <tr>
                      <th scope="col">Đơn vị</th>
                      <th scope="col">{limit ? 'Đã dùng / hạn mức' : 'Đã dùng'}</th>
                      <th scope="col">Số tệp</th>
                      <th scope="col">Rà soát</th>
                      <th scope="col">Tiết kiệm</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUnits.map((unit) => {
                      const ratio = limit ? unit.bytes / limit : 0;
                      const percent = Math.min(100, Math.round(ratio * 100));
                      const status =
                        ratio > 1
                          ? 'Vượt mức'
                          : ratio === 1
                            ? 'Đã đầy'
                            : ratio >= 0.8
                              ? 'Gần đầy'
                              : '';
                      const tone = ratio >= 1 ? 'full' : ratio >= 0.8 ? 'warn' : 'ok';
                      return (
                        <tr key={unit.id}>
                          <th scope="row">{unit.name}</th>
                          <td>
                            <div className="workplace-usage-cell">
                              <div className="workplace-usage-numbers">
                                <span>
                                  <strong>{fileSize(unit.bytes)}</strong>
                                  {limit > 0 && (
                                    <span className="helper"> / {fileSize(limit)}</span>
                                  )}
                                </span>
                                {status && (
                                  <span className="workplace-quota-status" data-tone={tone}>
                                    {status}
                                  </span>
                                )}
                              </div>
                              {limit > 0 && (
                                <div className="workplace-progress" aria-hidden="true">
                                  <span data-tone={tone} style={{ width: `${percent}%` }} />
                                </div>
                              )}
                            </div>
                          </td>
                          <td>{numberFormat.format(unit.files)}</td>
                          <td>
                            {unit.review > 0 ? (
                              <span className="workplace-review-badge">
                                {numberFormat.format(unit.review)}
                              </span>
                            ) : (
                              <span className="helper">0</span>
                            )}
                          </td>
                          <td>{fileSize(unit.savedBytes ?? 0)}</td>
                        </tr>
                      );
                    })}
                    {filteredUnits.length === 0 && (
                      <tr>
                        <td colSpan={5} className="workplace-table-empty">
                          {usage.data.length === 0
                            ? 'Chưa có đơn vị.'
                            : 'Không tìm thấy đơn vị phù hợp.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </section>
    </div>
  );
}

export function Workplace({ section = 'schedule' }: { section?: 'schedule' | 'storage' }) {
  const info = useResource<Policy>('profile/calendar');
  const policy = info.data;

  async function savePolicy(path: string, input: Schedule | StoragePolicy) {
    await api(path, 'PATCH', input);
    info.setData((current) => current && { ...current, ...input });
  }

  return (
    <section
      className="workplace"
      aria-label={section === 'schedule' ? 'Lịch làm việc' : 'Lưu trữ tệp'}
    >
      <ErrorBox message={info.error} />
      {info.initialLoading && <Loading />}
      {policy &&
        (section === 'schedule' ? (
          <SchedulePanel
            policy={policy}
            save={(input) => savePolicy('profile/calendar/schedule', input)}
          />
        ) : (
          <StoragePanel policy={policy} save={(input) => savePolicy('profile/storage', input)} />
        ))}
    </section>
  );
}
