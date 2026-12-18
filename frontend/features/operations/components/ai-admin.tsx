'use client';

import {
  Avatar,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  PageHeader,
  Pagination,
  Search,
} from '@/components/shared';
import { DatePicker } from '@/components/shared/date-picker';
import { FilterSelect } from '@/components/shared/filter-controls';
import { HelpPopover } from '@/components/shared/help-popover';
import { useUnsavedNavigation } from '@/components/shared/use-unsaved-navigation';
import '@/components/shared/directory-page.css';
import '@/components/shared/workspace-list.css';
import { useSession } from '@/features/auth/hooks/use-session';
import { api } from '@/lib/api/client';
import { useResource } from '@/lib/api/use-resource';
import { normalizeSearchText } from '@/lib/format/search-text';
import { useEffect, useRef, useState } from 'react';
import {
  TbAdjustmentsHorizontal,
  TbAlertTriangle,
  TbArrowRight,
  TbChartAreaLine,
  TbChartBar,
  TbChartLine,
  TbEye,
  TbFilePlus,
  TbHistory,
  TbPencil,
  TbPlus,
  TbRefresh,
  TbShieldLock,
  TbSparkles,
  TbTrash,
  TbUserShield,
  TbX,
} from 'react-icons/tb';
import '../insights.css';
import { RingGauge } from './usage-charts';
import { TrendPlot } from '@/features/dashboard/components/trend-chart';

type Base = {
  enabled: boolean;
  limit: number;
  minutes: number;
  daily: number;
  tokens: number;
};

type Rule = Base & {
  kind: 'role' | 'user';
  id: string;
  until: string;
};

type ExtraFields = {
  formLimit: number;
  formDaily: number;
  formOutput: number;
  fillLimit: number;
  fillDaily: number;
  fillOutput: number;
  timeout: number;
  warning: number;
  inputPrice: number;
  outputPrice: number;
  budget: number;
};

type Policy = Base &
  ExtraFields & {
    strict?: boolean;
    overrides: Rule[];
  };

type Group = {
  userId: string;
  feature: string;
  day: string;
  status: string;
  calls: number;
  input: number;
  output: number;
  total: number;
  cost: number | null;
};

type Log = {
  id: string;
  feature: string;
  started: string;
  model: string;
  status: string;
  input: number | null;
  output: number | null;
  total: number | null;
  duration: number | null;
  cost: number | null;
  assignment: { userId: string; organizationalUnit: { name: string } };
};

type Report = {
  feedback?: { feature: string; action: string; _count: number }[];
  settings: Policy;
  revision: number;
  model: string;
  groups: Group[];
  spent: number | null;
  roles: { id: string; name: string }[];
  users: {
    id: string;
    fullName: string;
    employeeCode: string;
    unitName?: string | null;
    roleIds?: string[];
  }[];
};

type LogPage = { logs: Log[]; page: number; pageSize: number; total: number };

const statuses: Record<string, string> = {
  OK: 'Thành công',
  ERROR: 'Lỗi dịch vụ',
  INVALID: 'Phản hồi lỗi',
  LIMIT: 'Vượt hạn mức',
  DISABLED: 'Đã tắt',
  PENDING: 'Đang xử lý',
  BLOCKED: 'Bị chặn',
  TIMEOUT: 'Quá hạn chờ',
};

const maxLimits: Record<string, number> = {
  minutes: 1440,
  limit: 10000,
  formOutput: 8192,
  fillOutput: 2048,
  timeout: 120,
  warning: 100,
};

type UnitFieldSpec<K extends string> = {
  key: K;
  label: string;
  unit: string;
  money?: boolean;
};

const baseSpecs: UnitFieldSpec<keyof Omit<Base, 'enabled'>>[] = [
  { key: 'limit', label: 'Lượt tối đa', unit: 'lượt/kỳ' },
  { key: 'minutes', label: 'Chu kỳ', unit: 'phút' },
  { key: 'daily', label: 'Theo ngày', unit: 'lượt/ngày' },
  { key: 'tokens', label: 'Trần token', unit: 'token/ngày' },
];

const numberFmt = new Intl.NumberFormat('vi-VN');
const compactToken = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace('.', ',')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.', ',').replace(/,0$/, '')}K`;
  return numberFmt.format(Math.round(n));
};
const formatUsdExact = (n: number) => {
  if (n > 0 && n < 0.000001) return '< $0,000001';
  return '$' + n.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
};
const formatUsd = (n: number) => {
  if (n === 0) return '$0,00';
  if (n < 0.0001) return '< $0,0001';
  if (n < 0.01) return '$' + n.toLocaleString('vi-VN', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  return '$' + n.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const formatBudgetCap = (n: number) =>
  '$' + n.toLocaleString('vi-VN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const formatPercent = (n: number) =>
  n > 0 && n < 0.01 ? '< 0,01%' : n.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '%';
const formatLogTime = (value: string) =>
  new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const formatLogTimeParts = (value: string) => {
  const date = new Date(value);
  return {
    time: date.toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: 'Asia/Ho_Chi_Minh',
    }),
    date: date.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Asia/Ho_Chi_Minh',
    }),
  };
};
const formatDuration = (ms: number | null) =>
  ms === null ? '—' : ms < 1000 ? `${numberFmt.format(ms)} ms` : `${numberFmt.format(ms / 1000)} s`;

function statusTone(status: string): 'is-online' | 'is-warning' | 'is-danger' | 'is-muted' {
  if (status === 'OK') return 'is-online';
  if (status === 'LIMIT' || status === 'PENDING') return 'is-warning';
  if (status === 'DISABLED') return 'is-muted';
  return 'is-danger';
}

function overrideValidity(until: string, today: string, enabled: boolean) {
  if (!enabled) return { label: 'Tắt AI', tone: 'is-danger' as const };
  if (!until) return { label: 'Hiệu lực', tone: 'is-online' as const };
  if (until < today) return { label: 'Hết hạn', tone: 'is-muted' as const };
  const diff = Math.ceil((Date.parse(until) - Date.parse(today)) / 86_400_000);
  if (diff <= 7) return { label: `Còn ${diff} ngày`, tone: 'is-warning' as const };
  return { label: 'Hiệu lực', tone: 'is-online' as const };
}

function UnitFields<T extends Record<string, unknown>>({
  prefix,
  obj,
  specs,
  update,
}: {
  prefix: string;
  obj: T;
  specs: UnitFieldSpec<keyof T & string>[];
  update: (next: T) => void;
}) {
  return (
    <div className="usage-fields-grid">
      {specs.map(({ key, label, unit, money }) => {
        const id = `${prefix}-${key}`;
        const raw = obj[key];
        const value =
          typeof raw === 'number' && Number.isFinite(raw) ? raw : raw === 0 ? 0 : '';
        return (
          <div className="usage-unit-field" key={key}>
            <label htmlFor={id}>{label}</label>
            <div className="usage-unit-control">
              <input
                id={id}
                type="number"
                required
                min={money ? 0 : 1}
                max={maxLimits[key] ?? 100000000}
                step={money ? 'any' : 1}
                value={value}
                onChange={(e) =>
                  update({
                    ...obj,
                    [key]: Number.isNaN(e.target.valueAsNumber) ? '' : e.target.valueAsNumber,
                  })
                }
              />
              <span className="usage-unit-suffix" aria-hidden="true">
                {unit}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function quotaLabel(kind: Rule['kind']) {
  return kind === 'user' ? 'Nhân viên' : 'Vai trò';
}

function QuotaEditor({
  initial,
  defaults,
  users,
  roles,
  overrides,
  busy,
  error,
  onSave,
  onClose,
}: {
  initial: Rule | null;
  defaults: Base;
  users: Report['users'];
  roles: Report['roles'];
  overrides: Rule[];
  busy: boolean;
  error: string;
  onSave: (rule: Rule) => void | Promise<void>;
  onClose: () => void;
}) {
  const { limit, minutes, daily, tokens } = defaults;
  const [rule, setRule] = useState<Rule>(
    () => initial ?? { kind: 'user', id: '', until: '', enabled: true, limit, minutes, daily, tokens },
  );
  const [term, setTerm] = useState('');
  const [selectionRequired, setSelectionRequired] = useState(false);
  const queryWords = normalizeSearchText(term).split(' ').filter(Boolean);
  const targets = rule.kind === 'user'
    ? users.map((user) => ({
        id: user.id,
        name: user.fullName,
        detail: [user.employeeCode, user.unitName].filter(Boolean).join(' · '),
      }))
    : roles.map((role) => ({ ...role, detail: '' }));
  const used = new Set(overrides.filter((item) => item.kind === rule.kind).map((item) => item.id));
  const selected = targets.find(({ id }) => id === rule.id);
  const options = targets.filter(({ id, name, detail }) => {
    if (used.has(id)) return false;
    const searchable = normalizeSearchText(name + ' ' + detail);
    return queryWords.every((word) => searchable.includes(word));
  });

  return (
    <Modal className="ai-quota-modal" title={initial ? 'Chỉnh sửa hạn mức riêng' : 'Thêm hạn mức riêng'} onClose={() => { if (!busy) onClose(); }}>
      <form
        className="directory-dialog-form ai-quota-editor"
        onSubmit={(event) => {
          event.preventDefault();
          if (!rule.id) {
            setSelectionRequired(true);
            return;
          }
          void onSave(rule);
        }}
      >
        <ErrorBox message={error} />
        <fieldset disabled={busy} className="ai-quota-fieldset">
        <div className="ai-quota-editor-body">
          {initial ? (
            <div className="ai-quota-selected">
              {rule.kind === 'user' ? (
                <Avatar small id={rule.id} name={selected?.name ?? rule.id} />
              ) : (
                <span className="usage-role-avatar" aria-hidden="true">
                  <TbShieldLock size={16} />
                </span>
              )}
              <div className="ai-quota-selected-info">
                <strong>{selected?.name ?? 'Đối tượng không còn trong danh mục'}</strong>
                <span>{selected?.detail || quotaLabel(rule.kind)}</span>
              </div>
            </div>
          ) : (
            <div className="ai-quota-target">
              <div className="ai-quota-target-bar">
                <div className="usage-segmented ai-quota-kind" role="group" aria-label="Loại đối tượng">
                  {(['user', 'role'] as const).map((kind) => (
                    <button
                      type="button"
                      key={kind}
                      aria-pressed={rule.kind === kind}
                      onClick={() => {
                        if (kind === rule.kind) return;
                        setRule({ ...rule, kind, id: '' });
                        setTerm('');
                        setSelectionRequired(false);
                      }}
                    >
                      {quotaLabel(kind)}
                    </button>
                  ))}
                </div>
                <Search
                  label={rule.kind === 'user' ? 'Tìm nhân viên' : 'Tìm vai trò'}
                  placeholder={rule.kind === 'user' ? 'Tên, mã nhân viên hoặc đơn vị…' : 'Tên vai trò…'}
                  value={term}
                  onChange={setTerm}
                />
              </div>
              <fieldset className="ai-quota-options">
                <legend className="sr-only">Chọn {quotaLabel(rule.kind).toLocaleLowerCase('vi')}</legend>
                {options.slice(0, 50).map((target) => (
                  <label className="ai-quota-option" key={target.id}>
                    <input
                      type="radio"
                      name="quota-target"
                      checked={target.id === rule.id}
                      onChange={() => {
                        setRule({ ...rule, id: target.id });
                        setSelectionRequired(false);
                      }}
                    />
                    <span>
                      <strong>{target.name}</strong>
                      {target.detail && <small>{target.detail}</small>}
                    </span>
                  </label>
                ))}
                {!options.length && (
                  <p className="usage-inline-note">
                    {term.trim() ? 'Không tìm thấy đối tượng có thể thêm.' : 'Không còn đối tượng có thể thêm.'}
                  </p>
                )}
              </fieldset>
              {options.length > 50 && (
                <p className="usage-inline-note">
                  Đang hiện 50/{numberFmt.format(options.length)} kết quả. Nhập thêm để thu hẹp danh sách.
                </p>
              )}
              {selectionRequired && <ErrorBox message="Chọn một đối tượng trong danh sách." />}
            </div>
          )}

          <div className="ai-quota-switch-row">
            <div>
              <strong>Cho phép sử dụng AI</strong>
              <p className="usage-inline-note">Tắt để chặn đối tượng này gọi AI.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Cho phép sử dụng AI"
              aria-checked={rule.enabled}
              className="usage-switch-btn"
              onClick={() => setRule({ ...rule, enabled: !rule.enabled })}
            >
              <span className="usage-switch-thumb" />
            </button>
          </div>

          <div className={!rule.enabled ? 'is-dimmed' : undefined}>
            <UnitFields prefix="quota-field" obj={rule} specs={baseSpecs} update={setRule} />
          </div>

          <div className="ai-quota-expiry">
            <div>
              <label htmlFor="quota-expiry">Hiệu lực đến</label>
              <p className="usage-inline-note">Để trống nếu không giới hạn thời gian.</p>
            </div>
            <div className="ai-quota-expiry-control">
              <DatePicker id="quota-expiry" value={rule.until} onChange={(until) => setRule({ ...rule, until })} />
              {rule.until && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Xóa ngày hết hạn"
                  title="Xóa ngày hết hạn"
                  onClick={() => setRule({ ...rule, until: '' })}
                >
                  <TbX size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
        </fieldset>
        <div className="modal-actions">
          <button type="button" className="button" disabled={busy} onClick={onClose}>Hủy</button>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu hạn mức'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const rangePresets = [
  { id: '1', label: 'Hôm nay' },
  { id: '7', label: '7 ngày' },
  { id: '30', label: '30 ngày' },
  { id: '90', label: '90 ngày' },
];

export function AiAdmin() {
  const { notify, confirm } = useSession();
  const [tab, setTab] = useState(0);
  const [days, setDays] = useState('30');
  const [page, setPage] = useState(1);
  const [peoplePage, setPeoplePage] = useState(1);
  const [chartMetric, setChartMetric] = useState<'calls' | 'tokens'>('calls');
  const [chartMode, setChartMode] = useState<'line' | 'bar'>('line');
  const [logFeature, setLogFeature] = useState('');
  const [logStatus, setLogStatus] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [logQuery, setLogQuery] = useState('');
  const [selectedLog, setSelectedLog] = useState<Log | null>(null);
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setLogQuery(logSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [logSearch]);

  const logPending = logSearch.trim() !== logQuery;
  const logParams = new URLSearchParams({
    days, page: String(page), feature: logFeature, status: logStatus, q: logQuery,
  });
  const logs = useResource<LogPage>(tab === 3 && !logPending ? 'usage/ai/logs?' + logParams : null);
  const res = useResource<Report>('usage/ai?summary=1&days=' + days);
  const [draft, setDraft] = useState<{ settings: Policy; revision: number } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [quotaEditor, setQuotaEditor] = useState<{ initial: Rule | null } | null>(null);
  const [quotaError, setQuotaError] = useState('');
  const [quotaFilter, setQuotaFilter] = useState('');
  const [quotaKindFilter, setQuotaKindFilter] = useState<'' | 'user' | 'role'>('');
  const [quotaPage, setQuotaPage] = useState(1);
  const quotaTrigger = useRef<HTMLButtonElement>(null);

  useUnsavedNavigation(() => Boolean(draft));

  const data = res.data;
  const saved = data?.settings;
  const config = draft?.settings ?? saved;

  const change = (settings: Policy) => {
    if (!data) return;
    setDraft({ settings, revision: draft?.revision ?? data.revision });
    setError('');
  };

  const configKeys = (Object.keys(saved ?? {}) as (keyof Policy)[]).filter((k) => k !== 'overrides');
  const configChanges = draft && config && saved
    ? configKeys.filter((k) => String(config[k] ?? false) !== String(saved[k] ?? false)).length
    : 0;

  const tabItems = [
    { label: 'Tổng quan', icon: TbChartAreaLine, dirty: false },
    { label: 'Cấu hình', icon: TbAdjustmentsHorizontal, dirty: configChanges > 0 },
    { label: 'Hạn mức riêng', icon: TbUserShield, dirty: false },
    { label: 'Nhật ký', icon: TbHistory, dirty: false },
  ];

  const dock = (
    <div className="panel cloud-surface usage-dock">
      <div className="usage-tabs" role="group" aria-label="Phân mục AI">
        {tabItems.map((item, i) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i);
                if (i === 3) setPage(1);
              }}
            >
              <Icon size={17} aria-hidden="true" />
              {item.label}
              {item.dirty && <span className="usage-tab-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="usage-dock-right">
        {(tab === 0 || tab === 3) && (
          <div className="usage-segmented" role="group" aria-label="Khoảng thời gian">
            {rangePresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={days === preset.id}
                onClick={() => {
                  setDays(preset.id);
                  setPage(1);
                  setPeoplePage(1);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}

        <div className="toolbar-actions">
          <button
            type="button"
            className="icon-button"
            aria-label="Làm mới"
            title="Làm mới"
            disabled={Boolean(draft) || busy || res.loading || logs.loading}
            onClick={tab === 3 ? logs.reload : res.reload}
          >
            <TbRefresh size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  if (!data || !saved || !config) {
    return (
      <section className="directory-page workspace-list usage-page" aria-label="Quản lý AI">
        <PageHeader hideTitle title="Quản lý AI" />
        {dock}
        {res.error ? <ErrorBox message={res.error} /> : <Loading />}
      </section>
    );
  }

  const userMap = new Map(data.users.map((u) => [u.id, u]));
  const roles = new Map(data.roles.map((r) => [r.id, r.name]));

  const sum = (rows: Group[], field: 'calls' | 'input' | 'output' | 'total' | 'cost') =>
    rows.reduce((s, r) => s + (r[field] ?? 0), 0);

  const groups = data.groups;
  const actual = groups.filter((g) => !['LIMIT', 'DISABLED'].includes(g.status));
  const calls = sum(actual, 'calls');
  const blockedCalls = sum(groups, 'calls') - calls;
  const successCalls = sum(
    actual.filter((g) => g.status === 'OK'),
    'calls',
  );
  const successPct = calls ? Math.round((1000 * successCalls) / calls) / 10 : null;
  const tokenIn = sum(actual, 'input');
  const tokenOut = sum(actual, 'output');
  const tokenTotal = sum(actual, 'total');
  const hasPrices = saved.inputPrice > 0 || saved.outputPrice > 0;
  const hasCost = actual.some((x) => x.cost !== null);
  const totalCost = sum(actual, 'cost');

  const formCalls = sum(
    actual.filter((g) => g.feature === 'form'),
    'calls',
  );
  const fillCalls = sum(
    actual.filter((g) => g.feature === 'fill'),
    'calls',
  );

  const quotaRows = saved.overrides.map((rule) => {
    const user = rule.kind === 'user' ? userMap.get(rule.id) : undefined;
    const name = (rule.kind === 'user' ? user?.fullName : roles.get(rule.id)) ?? 'Đối tượng không còn trong danh mục';
    const detail = [user?.employeeCode, user?.unitName].filter(Boolean).join(' · ');
    const key = rule.kind + ':' + rule.id;
    return { rule, name, detail, key };
  }).filter(({ name, detail, rule }) =>
    (!quotaKindFilter || rule.kind === quotaKindFilter) &&
    normalizeSearchText(name + ' ' + detail + ' ' + quotaLabel(rule.kind)).includes(normalizeSearchText(quotaFilter)),
  );
  const quotaPageSize = 10;
  const currentQuotaPage = Math.min(quotaPage, Math.max(1, Math.ceil(quotaRows.length / quotaPageSize)));
  const visibleQuotaRows = quotaRows.slice((currentQuotaPage - 1) * quotaPageSize, currentQuotaPage * quotaPageSize);
  const hasQuotaFilters = Boolean(quotaFilter.trim() || quotaKindFilter);

  const nowVN = new Date(Date.now() + 7 * 3600000);
  const today = nowVN.toISOString().slice(0, 10);

  const dailyMap = new Map<string, { calls: number; tokens: number }>();
  for (const g of actual) {
    const prev = dailyMap.get(g.day) ?? { calls: 0, tokens: 0 };
    dailyMap.set(g.day, { calls: prev.calls + g.calls, tokens: prev.tokens + g.total });
  }
  const chartDays = Number(days);
  const chartPoints = Array.from({ length: chartDays }, (_, index) => {
    const date = new Date(nowVN);
    date.setUTCDate(date.getUTCDate() - (chartDays - 1 - index));
    const day = date.toISOString().slice(0, 10);
    const [year, month, dateOfMonth] = day.split('-');
    const total = dailyMap.get(day);
    return {
      key: day,
      label: `${dateOfMonth}/${month}`,
      detail: `${dateOfMonth}/${month}/${year}`,
      count: (chartMetric === 'calls' ? total?.calls : total?.tokens) ?? 0,
    };
  });

  const fbCount = (feature: 'form' | 'fill', action: string) =>
    data.feedback?.find((f) => f.feature === feature && f.action === action)?._count ?? 0;
  const formPos = fbCount('form', 'positive');
  const formNeg = fbCount('form', 'negative');
  const formApply = fbCount('form', 'apply');
  const fillPos = fbCount('fill', 'positive');
  const fillNeg = fbCount('fill', 'negative');
  const fillApply = fbCount('fill', 'apply');
  const totalPos = formPos + fillPos;
  const totalRated = totalPos + formNeg + fillNeg;
  const helpfulPct = totalRated > 0 ? (100 * totalPos) / totalRated : 0;
  const totalApplied = formApply + fillApply;

  const empStats = new Map<
    string,
    { calls: number; tokens: number; cost: number | null }
  >();
  for (const g of actual) {
    const prev = empStats.get(g.userId) ?? { calls: 0, tokens: 0, cost: null };
    empStats.set(g.userId, {
      calls: prev.calls + g.calls,
      tokens: prev.tokens + g.total,
      cost: g.cost === null ? prev.cost : (prev.cost ?? 0) + g.cost,
    });
  }
  const activeOverrides = saved.overrides.filter((o) => !o.until || o.until >= today);
  const getEffectiveQuota = (userId: string) => {
    const personal = activeOverrides.find((o) => o.kind === 'user' && o.id === userId);
    if (personal) {
      return { daily: personal.daily, enabled: saved.enabled && personal.enabled, isCustom: true };
    }
    const u = userMap.get(userId);
    const roleRules = u?.roleIds?.length
      ? activeOverrides.filter((o) => o.kind === 'role' && u.roleIds!.includes(o.id))
      : [];
    if (roleRules.length) {
      return {
        daily: Math.min(...roleRules.map((r) => r.daily)),
        enabled: saved.enabled && roleRules.every((r) => r.enabled),
        isCustom: true,
      };
    }
    return { daily: saved.daily, enabled: saved.enabled, isCustom: false };
  };
  const peoplePageSize = 5;
  const rankedEmployees = [...empStats.entries()]
    .sort((a, b) => b[1].calls - a[1].calls || b[1].tokens - a[1].tokens || a[0].localeCompare(b[0]));
  const currentPeoplePage = Math.min(peoplePage, Math.max(1, Math.ceil(rankedEmployees.length / peoplePageSize)));
  const visibleEmployees = rankedEmployees.slice((currentPeoplePage - 1) * peoplePageSize, currentPeoplePage * peoplePageSize);

  const budgetLimit = saved.budget;
  const monthSpent = data.spent;
  const effectiveMonthSpent = monthSpent ?? (hasPrices ? 0 : null);
  const budgetPct =
    budgetLimit > 0 && effectiveMonthSpent !== null ? (effectiveMonthSpent / budgetLimit) * 100 : 0;
  const budgetRemaining =
    budgetLimit > 0 && effectiveMonthSpent !== null ? budgetLimit - effectiveMonthSpent : null;
  const isNearBudget = budgetLimit > 0 && budgetPct >= saved.warning;
  const isOverBudget = budgetLimit > 0 && budgetPct >= 100;
  const budgetBarWidth = budgetPct > 0 ? Math.min(100, Math.max(budgetPct, 0.8)) : 0;

  const logPage = logs.data;

  function closeQuotaEditor() {
    setQuotaEditor(null);
    setQuotaError('');
    requestAnimationFrame(() => quotaTrigger.current?.focus());
  }

  async function persistOverrides(nextOverrides: Rule[], successMessage: string, fromModal = false) {
    if (!data || !saved || busy) return false;
    setBusy(true);
    if (fromModal) setQuotaError('');
    else setError('');
    try {
      const nextSaved: Policy = { ...saved, strict: Boolean(saved.strict), overrides: nextOverrides };
      const result = await api<{ revision: number }>('usage/ai', 'POST', {
        revision: data.revision,
        settings: nextSaved,
      });
      res.setData((previous) => previous && { ...previous, settings: nextSaved, revision: result.revision });
      setDraft((previous) =>
        previous
          ? { revision: result.revision, settings: { ...previous.settings, overrides: nextOverrides } }
          : null,
      );
      notify(successMessage);
      return true;
    } catch (err) {
      const message = (err as Error).message;
      if (fromModal) setQuotaError(message);
      else setError(message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function showPricing() {
    setTab(1);
    requestAnimationFrame(() => document.getElementById('ai-cost-inputPrice')?.focus());
  }

  async function submitSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !config || busy) return;
    if (
      config.strict &&
      (!Number(config.budget) || !Number(config.inputPrice) || !Number(config.outputPrice))
    ) {
      setError('Cần nhập Ngân sách tháng và cả hai đơn giá (> 0) khi bật khóa trần ngân sách.');
      setTab(1);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const settings = { ...config, strict: Boolean(config.strict) };
      const result = await api<{ revision: number }>('usage/ai', 'POST', {
        revision: draft.revision,
        settings,
      });
      res.setData((previous) => previous && { ...previous, settings, revision: result.revision });
      setDraft(null);
      notify('Đã lưu cấu hình AI.');
      res.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const saveControls = draft && (
    <div className="usage-floating-save" role="region" aria-label="Lưu thay đổi cấu hình">
      <span className="usage-floating-label" role="status">
        <span className="usage-tab-dot" aria-hidden="true" />
        {configChanges > 0 ? `${configChanges} thay đổi chưa lưu` : 'Chưa lưu'}
      </span>
      <div className="usage-floating-actions">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => {
            setDraft(null);
            setError('');
            res.reload();
          }}
        >
          Hủy thay đổi
        </button>
        <button type="submit" className="button primary" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu cấu hình'}
        </button>
      </div>
    </div>
  );

  return (
    <section className="directory-page workspace-list usage-page ai-admin-page" aria-label="Quản lý AI">
      <PageHeader hideTitle title="Quản lý AI" />

      {dock}
      <ErrorBox message={error || res.error} />

      {tab === 0 && (
        <>
          <section className="panel cloud-surface usage-skyline ai-skyline" aria-label="Chỉ số tổng quan AI">
            <div className="usage-skyline-metrics">
              <div className="usage-metric-cell">
                <span className="usage-metric-label">Lượt gọi</span>
                <strong className="usage-metric-value">{numberFmt.format(calls)}</strong>
                {(formCalls > 0 || fillCalls > 0 || blockedCalls > 0) && (
                  <span className="usage-metric-tags">
                    <span>{numberFmt.format(formCalls)} mẫu</span>
                    <span>·</span>
                    <span>{numberFmt.format(fillCalls)} đơn</span>
                    {blockedCalls > 0 && <span>· {numberFmt.format(blockedCalls)} chặn</span>}
                  </span>
                )}
              </div>

              <div className="usage-metric-cell">
                <span className="usage-metric-label">Thành công</span>
                <strong className="usage-metric-value">
                  {successPct !== null ? `${String(successPct).replace('.', ',')}%` : '—'}
                </strong>
                {calls > 0 && (
                  <span className="usage-metric-tags">
                    {numberFmt.format(successCalls)}/{numberFmt.format(calls)}
                  </span>
                )}
              </div>

              <div className="usage-metric-cell">
                <span className="usage-metric-label">Token</span>
                <strong className="usage-metric-value">{compactToken(tokenTotal)}</strong>
                {tokenTotal > 0 && (
                  <span className="usage-metric-tags">
                    {compactToken(tokenIn)} vào · {compactToken(tokenOut)} ra
                  </span>
                )}
              </div>

              <div className="usage-metric-cell">
                <span className="usage-metric-label">
                  Chi phí
                  {isNearBudget && (
                    <TbAlertTriangle size={13} style={{ color: '#f59e0b' }} aria-hidden="true" />
                  )}
                </span>
                <strong
                  className="usage-metric-value"
                  title={hasCost ? formatUsdExact(totalCost) : undefined}
                >
                  {hasCost ? formatUsd(totalCost) : '—'}
                </strong>
                {!hasPrices ? (
                  <button type="button" className="text-link usage-pricing-link" onClick={showPricing}>
                    Cài đơn giá <TbArrowRight size={14} aria-hidden="true" />
                  </button>
                ) : budgetLimit > 0 ? (
                  <span
                    className="usage-metric-tags ai-budget-inline"
                    title={
                      effectiveMonthSpent !== null && budgetRemaining !== null
                        ? `Tháng này: ${formatUsdExact(effectiveMonthSpent)} / ${formatUsd(budgetLimit)} · ${
                            budgetRemaining < 0
                              ? `Vượt ${formatUsd(Math.abs(budgetRemaining))}`
                              : `Còn lại ${formatUsd(budgetRemaining)}`
                          } · Cảnh báo ${saved.warning}%`
                        : undefined
                    }
                  >
                    <span className="ai-budget-mini-track" aria-hidden="true">
                      <span
                        className={`ai-budget-mini-fill ${isOverBudget ? 'is-danger' : isNearBudget ? 'is-warning' : ''}`}
                        style={{ width: `${budgetBarWidth}%` }}
                      />
                    </span>
                    <span>
                      {effectiveMonthSpent !== null ? formatPercent(budgetPct) : '—'} · {formatBudgetCap(budgetLimit)}
                    </span>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="text-link usage-pricing-link"
                    onClick={() => setTab(1)}
                  >
                    Đặt ngân sách <TbArrowRight size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </section>

          <div className="usage-bento">
            <section className="panel cloud-surface usage-card usage-trend usage-span-8" aria-labelledby="ai-trend-title">
              <div className="usage-card-head">
                <div className="usage-chart-heading">
                  <h2 id="ai-trend-title">Hoạt động AI</h2>
                  <span className={`usage-pill ${saved.enabled ? 'is-online' : 'is-offline'}`}>
                    <span className="usage-dot" aria-hidden="true" />
                    {saved.enabled ? 'AI đang bật' : 'AI đã tắt'}
                  </span>
                  <span className="usage-model">{data.model}</span>
                </div>
                <div className="usage-chart-controls">
                  <div className="usage-segmented" role="group" aria-label="Chỉ số biểu đồ">
                    <button
                      type="button"
                      aria-pressed={chartMetric === 'calls'}
                      onClick={() => setChartMetric('calls')}
                    >
                      Lượt
                    </button>
                    <button
                      type="button"
                      aria-pressed={chartMetric === 'tokens'}
                      onClick={() => setChartMetric('tokens')}
                    >
                      Token
                    </button>
                  </div>
                  <div className="usage-segmented" role="group" aria-label="Dạng biểu đồ">
                    <button
                      type="button"
                      aria-label="Biểu đồ đường"
                      aria-pressed={chartMode === 'line'}
                      onClick={() => setChartMode('line')}
                    >
                      <TbChartLine size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Biểu đồ cột"
                      aria-pressed={chartMode === 'bar'}
                      onClick={() => setChartMode('bar')}
                    >
                      <TbChartBar size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
              <TrendPlot
                buckets={chartPoints}
                unit={chartMetric === 'calls' ? 'lượt gọi' : 'token'}
                mode={chartMode}
              />
            </section>
            <section className="panel cloud-surface usage-card usage-span-4 usage-feedback-card">
              <div className="usage-card-head">
                <h2>Phản hồi AI</h2>
              </div>
              <div className="usage-feedback-body">
                <RingGauge
                  percent={helpfulPct}
                  size={70}
                  strokeWidth={6.5}
                  label={totalRated ? formatPercent(helpfulPct) : '—'}
                />
                <div>
                  <strong>{totalRated ? `${numberFmt.format(totalPos)}/${numberFmt.format(totalRated)} đánh giá hữu ích` : 'Chưa có đánh giá'}</strong>
                  {totalRated > 0 && (
                    <span className="subtext">{numberFmt.format(totalRated - totalPos)} đánh giá chưa hữu ích</span>
                  )}
                </div>
              </div>
              <div className="usage-feedback-bars">
                <h3>Lượt áp dụng đề xuất</h3>
                {([{ label: 'Tạo mẫu', count: formApply }, { label: 'Điền đơn', count: fillApply }]).map(({ label, count }) => (
                  <div className="usage-progress-row" key={label}>
                    <div className="usage-progress-label">
                      <span>{label}</span>
                      <strong>{numberFmt.format(count)}</strong>
                    </div>
                    <div className="usage-progress-track" aria-hidden="true">
                      <div className="usage-progress-fill" style={{ width: `${totalApplied ? (100 * count) / totalApplied : 0}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {rankedEmployees.length > 0 && (
            <section
              className="panel cloud-surface usage-table-card usage-employee-table"
              aria-label="Nhân sự đã dùng AI"
            >
              <div className="usage-table-toolbar">
                <div className="usage-card-head">
                  <h2>Nhân sự đã dùng AI</h2>
                </div>
                <span className="usage-summary-text">
                  {rankedEmployees.length <= peoplePageSize
                    ? `Top ${rankedEmployees.length}`
                    : `${numberFmt.format(rankedEmployees.length)} nhân sự`}
                </span>
              </div>

              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Nhân viên</th>
                      <th scope="col" className="num">
                        Lượt gọi
                      </th>
                      <th scope="col" className="num">
                        Hạn mức
                      </th>
                      <th scope="col" className="num">
                        Token
                      </th>
                      <th scope="col" className="num">
                        Chi phí
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEmployees.map(([userId, stat]) => {
                      const u = userMap.get(userId);
                      const quota = getEffectiveQuota(userId);

                      return (
                        <tr key={userId}>
                          <td>
                            <div className="person-cell">
                              <Avatar small id={userId} name={u?.fullName ?? userId} />
                              <div className="person-meta">
                                <div className="person-name-row">
                                  <b>{u?.fullName ?? userId}</b>
                                  {quota.isCustom && <span className="usage-pill is-info">Riêng</span>}
                                </div>
                                {(u?.unitName || u?.employeeCode) && (
                                  <span className="subtext">{u.unitName || u.employeeCode}</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="num usage-emp-strong">{numberFmt.format(stat.calls)}</td>
                          <td className="num usage-emp-muted">
                            {quota.enabled ? `${numberFmt.format(quota.daily)}/ngày` : 'Đã tắt'}
                          </td>
                          <td className="num usage-emp-muted">{compactToken(stat.tokens)}</td>
                          <td
                            className="num usage-emp-strong"
                            title={stat.cost !== null ? formatUsdExact(stat.cost) : undefined}
                          >
                            {stat.cost === null ? '—' : formatUsd(stat.cost)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {rankedEmployees.length > peoplePageSize && (
                <Pagination
                  page={currentPeoplePage}
                  pageSize={peoplePageSize}
                  total={rankedEmployees.length}
                  onChange={setPeoplePage}
                />
              )}
            </section>
          )}
        </>
      )}

      {/* ==================== TAB 1 & TAB 2: CẤU HÌNH + HẠN MỨC RIÊNG ==================== */}
      {tab === 1 && (
        <form className="usage-config-stack" onSubmit={submitSettings}>
          <fieldset disabled={busy} className="usage-config-fieldset">
            <section className="panel cloud-surface usage-card">
              <div className="usage-card-head">
                <h2>Hạn mức mặc định</h2>
                <div className={`usage-switch-pill ${!config.enabled ? 'is-off' : ''}`}>
                  <span>AI toàn hệ thống</span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="AI toàn hệ thống"
                    aria-checked={config.enabled}
                    className="usage-switch-btn"
                    onClick={() => {
                      if (config.enabled) setConfirmDisableOpen(true);
                      else change({ ...config, enabled: true });
                    }}
                  >
                    <span className="usage-switch-thumb" />
                  </button>
                </div>
              </div>

              <UnitFields prefix="ai-cfg" obj={config} specs={baseSpecs} update={change} />
            </section>

            <div className="usage-bento">
              <section
                className={`panel cloud-surface usage-card usage-span-6 ${
                  !config.enabled ? 'is-dimmed' : ''
                }`}
              >
                <div className="usage-card-head">
                  <h2>
                    <TbFilePlus size={17} aria-hidden="true" />
                    Tạo mẫu
                  </h2>
                </div>
                <UnitFields
                  prefix="ai-form"
                  obj={config}
                  specs={[
                    { key: 'formLimit', label: 'Theo kỳ', unit: 'lượt' },
                    { key: 'formDaily', label: 'Theo ngày', unit: 'lượt/ngày' },
                    { key: 'formOutput', label: 'Đầu ra', unit: 'token' },
                  ]}
                  update={change}
                />
              </section>

              <section
                className={`panel cloud-surface usage-card usage-span-6 ${
                  !config.enabled ? 'is-dimmed' : ''
                }`}
              >
                <div className="usage-card-head">
                  <h2>
                    <TbSparkles size={17} aria-hidden="true" />
                    Điền đơn
                  </h2>
                </div>
                <UnitFields
                  prefix="ai-fill"
                  obj={config}
                  specs={[
                    { key: 'fillLimit', label: 'Theo kỳ', unit: 'lượt' },
                    { key: 'fillDaily', label: 'Theo ngày', unit: 'lượt/ngày' },
                    { key: 'fillOutput', label: 'Đầu ra', unit: 'token' },
                  ]}
                  update={change}
                />
              </section>
            </div>

            <section className="panel cloud-surface usage-card">
              <div className="usage-card-head">
                <h2>Ngân sách & Đơn giá</h2>
                <div className="usage-switch-pill">
                  <span>Khóa khi chạm trần</span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Khóa khi chạm trần ngân sách"
                    aria-checked={Boolean(config.strict)}
                    className="usage-switch-btn"
                    onClick={() => change({ ...config, strict: !config.strict })}
                  >
                    <span className="usage-switch-thumb" />
                  </button>
                </div>
              </div>

              <UnitFields
                prefix="ai-cost"
                obj={config}
                specs={[
                  { key: 'budget', label: 'Ngân sách tháng', unit: 'USD', money: true },
                  { key: 'warning', label: 'Cảnh báo', unit: '%' },
                  { key: 'timeout', label: 'Chờ tối đa', unit: 'giây' },
                  { key: 'inputPrice', label: 'Đơn giá đầu vào', unit: 'USD/1M token', money: true },
                  { key: 'outputPrice', label: 'Đơn giá đầu ra', unit: 'USD/1M token', money: true },
                ]}
                update={change}
              />
              <p className="usage-inline-note">
                Nhập đơn giá của model {data.model}. Chi phí và số đã dùng trong ngân sách được
                ghi theo đơn giá tại thời điểm gọi AI. Lượt đã chạy khi chưa có đơn giá không được tính lại.
              </p>
            </section>
          </fieldset>
          {saveControls}
        </form>
      )}

      {tab === 2 && (
        <div className="usage-config-stack">
          <div className="directory-toolbar" role="group" aria-label="Tìm và lọc hạn mức riêng">
            <Search
              size="large"
              label="Tìm hạn mức riêng"
              placeholder="Tìm theo tên, mã nhân viên, đơn vị hoặc vai trò…"
              value={quotaFilter}
              onChange={(value) => {
                setQuotaFilter(value);
                setQuotaPage(1);
              }}
            />
            <FilterSelect
              size="large"
              label="Loại đối tượng"
              value={quotaKindFilter}
              onChange={(e) => {
                setQuotaKindFilter(e.target.value as '' | 'user' | 'role');
                setQuotaPage(1);
              }}
            >
              <option value="">Tất cả đối tượng</option>
              <option value="user">Nhân viên</option>
              <option value="role">Vai trò</option>
            </FilterSelect>
            {hasQuotaFilters && (
              <button
                type="button"
                className="button"
                onClick={() => {
                  setQuotaFilter('');
                  setQuotaKindFilter('');
                  setQuotaPage(1);
                }}
              >
                Xóa bộ lọc
              </button>
            )}
            <span className="directory-count" role="status">
              {numberFmt.format(quotaRows.length)} hạn mức
            </span>
            <div className="toolbar-actions">
              <HelpPopover label="Cách đặt hạn mức riêng">
                Bấm Thêm hạn mức để cấu hình trong cửa sổ bật lên và lưu trực tiếp.
                Hạn mức nhân viên được ưu tiên trước vai trò và cấu hình mặc định.
              </HelpPopover>
              <button
                type="button"
                className="button primary"
                disabled={busy || saved.overrides.length >= 500}
                onClick={(event) => {
                  quotaTrigger.current = event.currentTarget;
                  setQuotaError('');
                  setQuotaEditor({ initial: null });
                }}
              >
                <TbPlus size={18} aria-hidden="true" />
                Thêm hạn mức
              </button>
            </div>
          </div>

          <section className="panel cloud-surface usage-table-card ai-quota-list" aria-label="Danh sách hạn mức riêng">
            {visibleQuotaRows.length > 0 ? (
              <>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Đối tượng</th>
                        <th scope="col">Loại</th>
                        <th scope="col" className="num">Hạn mức lượt</th>
                        <th scope="col" className="num">Trần token</th>
                        <th scope="col">Hiệu lực đến</th>
                        <th scope="col">Trạng thái</th>
                        <th scope="col" className="num">
                          <span className="sr-only">Thao tác</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleQuotaRows.map(({ rule, name, detail, key }) => {
                        const validity = overrideValidity(rule.until, today, rule.enabled);
                        return (
                          <tr key={key}>
                            <td>
                              <div className="person-cell">
                                {rule.kind === 'user' ? (
                                  <Avatar small id={rule.id} name={name} />
                                ) : (
                                  <span className="usage-role-avatar" aria-hidden="true">
                                    <TbShieldLock size={16} />
                                  </span>
                                )}
                                <div className="person-meta">
                                  <b>{name}</b>
                                  {detail && <span className="subtext">{detail}</span>}
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="usage-pill is-muted">{quotaLabel(rule.kind)}</span>
                            </td>
                            <td className="num">
                              <strong className="ai-quota-primary-val">{numberFmt.format(rule.daily)}/ngày</strong>
                              <span className="subtext">
                                {numberFmt.format(rule.limit)} lượt / {numberFmt.format(rule.minutes)} phút
                              </span>
                            </td>
                            <td className="num usage-emp-muted">{compactToken(rule.tokens)}/ngày</td>
                            <td className="usage-emp-muted">
                              {rule.until ? rule.until.split('-').reverse().join('/') : 'Không giới hạn'}
                            </td>
                            <td>
                              <div className="ai-quota-status">
                                <span className={`usage-pill ${validity.tone}`}>
                                  <span className="usage-dot" aria-hidden="true" />
                                  {validity.label}
                                </span>
                              </div>
                            </td>
                            <td className="num">
                              <div className="ai-row-actions">
                                <button
                                  type="button"
                                  className="icon-button"
                                  disabled={busy}
                                  aria-label={`Chỉnh sửa hạn mức của ${name}`}
                                  title="Chỉnh sửa"
                                  onClick={(event) => {
                                    quotaTrigger.current = event.currentTarget;
                                    setQuotaError('');
                                    setQuotaEditor({ initial: rule });
                                  }}
                                >
                                  <TbPencil size={17} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className="icon-button ai-row-delete"
                                  disabled={busy}
                                  aria-label={`Bỏ hạn mức của ${name}`}
                                  title="Bỏ hạn mức"
                                  onClick={async () => {
                                    const ok = await confirm(
                                      'Bỏ hạn mức riêng?',
                                      `${name} sẽ quay về áp dụng hạn mức mặc định của hệ thống.`,
                                    );
                                    if (!ok) return;
                                    await persistOverrides(
                                      saved.overrides.filter((item) => item !== rule),
                                      'Đã bỏ hạn mức riêng.',
                                    );
                                  }}
                                >
                                  <TbTrash size={17} aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {quotaRows.length > quotaPageSize && (
                  <Pagination
                    page={currentQuotaPage}
                    pageSize={quotaPageSize}
                    total={quotaRows.length}
                    onChange={setQuotaPage}
                  />
                )}
              </>
            ) : (
              <Empty
                title={hasQuotaFilters ? 'Không tìm thấy hạn mức phù hợp' : 'Chưa có hạn mức riêng'}
                description={
                  hasQuotaFilters
                    ? 'Thử từ khóa khác hoặc xóa bộ lọc để xem lại danh sách.'
                    : 'Mọi nhân viên và vai trò hiện đang áp dụng hạn mức mặc định của hệ thống.'
                }
                action={
                  !hasQuotaFilters ? (
                    <button
                      type="button"
                      className="button primary"
                      disabled={busy}
                      onClick={(event) => {
                        quotaTrigger.current = event.currentTarget;
                        setQuotaError('');
                        setQuotaEditor({ initial: null });
                      }}
                    >
                      <TbPlus size={18} aria-hidden="true" />
                      Thêm hạn mức
                    </button>
                  ) : undefined
                }
              />
            )}
          </section>
        </div>
      )}

      {tab === 2 && quotaEditor && (
        <QuotaEditor
          initial={quotaEditor.initial}
          defaults={saved}
          users={data.users}
          roles={data.roles}
          overrides={saved.overrides}
          busy={busy}
          error={quotaError}
          onClose={closeQuotaEditor}
          onSave={async (rule) => {
            const existing = quotaEditor.initial;
            const keyMatches = (item: Rule) => item.kind === rule.kind && item.id === rule.id;
            if (!existing && saved.overrides.some(keyMatches)) return;
            const nextOverrides = existing
              ? saved.overrides.map((item) => (keyMatches(item) ? rule : item))
              : [rule, ...saved.overrides];
            const ok = await persistOverrides(
              nextOverrides,
              existing ? 'Đã cập nhật hạn mức riêng.' : 'Đã thêm hạn mức riêng.',
              true,
            );
            if (ok) closeQuotaEditor();
          }}
        />
      )}

      {/* ==================== TAB 3: NHẬT KÝ ==================== */}
      {tab === 3 && (
        <div className="usage-log-stack">
          <div className="directory-toolbar" role="group" aria-label="Tìm và lọc nhật ký AI">
            <Search
              size="large"
              label="Tìm nhật ký AI"
              placeholder="Tên, mã nhân viên, đơn vị hoặc model…"
              value={logSearch}
              onChange={(value) => {
                setLogSearch(value.slice(0, 120));
                setPage(1);
              }}
            />
            <FilterSelect
              size="large"
              label="Chức năng"
              value={logFeature}
              onChange={(e) => {
                setLogFeature(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Mọi tác vụ</option>
              <option value="form">Tạo mẫu</option>
              <option value="fill">Điền đơn</option>
            </FilterSelect>

            <FilterSelect
              size="large"
              label="Kết quả"
              value={logStatus}
              onChange={(e) => {
                setLogStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Mọi trạng thái</option>
              {Object.entries(statuses).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </FilterSelect>

            {(logFeature || logStatus || logSearch) && (
              <button
                type="button"
                className="button"
                onClick={() => {
                  setLogFeature('');
                  setLogStatus('');
                  setLogSearch('');
                  setLogQuery('');
                  setPage(1);
                }}
              >
                Xóa bộ lọc
              </button>
            )}

            <span className="directory-count" role="status">
              {logPage ? `${numberFmt.format(logPage.total)} lượt gọi` : ''}
            </span>
          </div>

          <section className="panel cloud-surface usage-table-card usage-ai-log" aria-label="Nhật ký AI">
            {logPending || (logs.loading && !logPage) ? (
              <Loading />
            ) : logs.error ? (
              <ErrorBox message={logs.error} />
            ) : logPage?.logs.length ? (
              <>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Thời điểm</th>
                        <th scope="col">Nhân sự</th>
                        <th scope="col">Tác vụ</th>
                        <th scope="col" className="num">
                          Token (vào → ra)
                        </th>
                        <th scope="col" className="num">
                          Thời lượng
                        </th>
                        <th scope="col">Trạng thái</th>
                        <th scope="col" className="num">
                          <span className="sr-only">Chi tiết</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {logPage.logs.map((l) => {
                        const u = userMap.get(l.assignment.userId);
                        const ts = formatLogTimeParts(l.started);
                        return (
                          <tr key={l.id}>
                            <td className="usage-log-time">
                              <time dateTime={l.started}>
                                <strong>{ts.time}</strong>
                                <span className="subtext">{ts.date}</span>
                              </time>
                            </td>
                            <td>
                              <div className="person-cell">
                                <Avatar
                                  small
                                  id={l.assignment.userId}
                                  name={u?.fullName ?? l.assignment.userId}
                                />
                                <div className="person-meta">
                                  <b>{u?.fullName ?? l.assignment.userId}</b>
                                  <span className="subtext">
                                    {l.assignment.organizationalUnit.name}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="usage-log-task">
                                <b>{l.feature === 'form' ? 'Tạo mẫu' : 'Điền đơn'}</b>
                                <span className="subtext">{l.model}</span>
                              </div>
                            </td>
                            <td className="num">
                              {l.input != null || l.output != null ? (
                                <span className="usage-token-flow">
                                  <span>{l.input != null ? numberFmt.format(l.input) : '—'}</span>
                                  <span aria-hidden="true">→</span>
                                  <strong>
                                    {l.output != null ? numberFmt.format(l.output) : '—'}
                                  </strong>
                                </span>
                              ) : (
                                <span className="usage-emp-muted">—</span>
                              )}
                            </td>
                            <td className="num usage-emp-muted">
                              {formatDuration(l.duration)}
                            </td>
                            <td>
                              <span className={`usage-pill ${statusTone(l.status)}`}>
                                <span className="usage-dot" aria-hidden="true" />
                                {statuses[l.status] ?? l.status}
                              </span>
                            </td>
                            <td className="num">
                              <button
                                type="button"
                                className="icon-button"
                                aria-label="Xem chi tiết lượt gọi"
                                title="Chi tiết"
                                onClick={() => setSelectedLog(l)}
                              >
                                <TbEye size={17} aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {logPage.total > logPage.pageSize && (
                  <Pagination
                    page={logPage.page}
                    pageSize={logPage.pageSize}
                    total={logPage.total}
                    onChange={setPage}
                  />
                )}
              </>
            ) : (
              <Empty title="Chưa có nhật ký" description="Không có lượt gọi AI trong bộ lọc này." />
            )}
          </section>
        </div>
      )}

      {/* Modal: Tắt AI */}
      {confirmDisableOpen && (
        <Modal title="Tắt AI toàn hệ thống?" onClose={() => setConfirmDisableOpen(false)}>
          <div className="usage-log-modal">
            <div className="usage-confirm-warn">
              <TbAlertTriangle size={20} aria-hidden="true" />
              <span>Tạo mẫu và Điền đơn sẽ tạm dừng sau khi bấm Lưu cấu hình.</span>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="button"
                onClick={() => setConfirmDisableOpen(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="button danger"
                onClick={() => {
                  setConfirmDisableOpen(false);
                  change({ ...config, enabled: false });
                }}
              >
                Tắt AI
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Chi tiết lượt gọi */}
      {selectedLog && (
        <Modal title="Chi tiết lượt gọi" onClose={() => setSelectedLog(null)}>
          {(() => {
            const u = userMap.get(selectedLog.assignment.userId);
            const inTok = selectedLog.input ?? 0;
            const outTok = selectedLog.output ?? 0;
            const sumTok = inTok + outTok;
            const inPct = sumTok > 0 ? Math.round((inTok / sumTok) * 100) : 0;

            return (
              <div className="usage-log-modal">
                <div className="usage-log-modal-head">
                  <div className="person-cell">
                    <Avatar
                      small
                      id={selectedLog.assignment.userId}
                      name={u?.fullName ?? selectedLog.assignment.userId}
                    />
                    <div>
                      <b>{u?.fullName ?? selectedLog.assignment.userId}</b>
                      <span className="subtext">
                        {selectedLog.assignment.organizationalUnit.name}
                      </span>
                    </div>
                  </div>
                  <span className={`usage-pill ${statusTone(selectedLog.status)}`}>
                    <span className="usage-dot" aria-hidden="true" />
                    {statuses[selectedLog.status] ?? selectedLog.status}
                  </span>
                </div>

                <div className="usage-log-meta-grid">
                  <div className="usage-log-meta-box">
                    <span>Tác vụ</span>
                    <strong>{selectedLog.feature === 'form' ? 'Tạo mẫu' : 'Điền đơn'}</strong>
                  </div>
                  <div className="usage-log-meta-box">
                    <span>Mô hình</span>
                    <strong>{selectedLog.model}</strong>
                  </div>
                  <div className="usage-log-meta-box">
                    <span>Thời điểm</span>
                    <strong>{formatLogTime(selectedLog.started)}</strong>
                  </div>
                  <div className="usage-log-meta-box">
                    <span>Thời lượng</span>
                    <strong>{formatDuration(selectedLog.duration)}</strong>
                  </div>
                  <div className="usage-log-meta-box">
                    <span>Chi phí ghi nhận</span>
                    <strong>{selectedLog.cost == null ? 'Chưa ghi nhận' : formatUsdExact(selectedLog.cost)}</strong>
                  </div>
                </div>

                <div className="usage-log-meta-box">
                  <div className="usage-progress-label">
                    <span>Token vào / ra</span>
                    <strong>
                      {numberFmt.format(inTok)} / {numberFmt.format(outTok)} (
                      {numberFmt.format(selectedLog.total ?? sumTok)})
                    </strong>
                  </div>
                  <div className="usage-token-split-bar" aria-hidden="true">
                    <div className="usage-token-in" style={{ width: `${inPct}%` }} />
                    <div
                      className="usage-token-out"
                      style={{ width: `${sumTok > 0 ? 100 - inPct : 0}%` }}
                    />
                  </div>
                </div>

                <div className="modal-actions">
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => setSelectedLog(null)}
                  >
                    Đóng
                  </button>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
    </section>
  );
}
