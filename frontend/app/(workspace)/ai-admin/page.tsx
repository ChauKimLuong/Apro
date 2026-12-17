'use client';
import { TokenChart } from '@/features/operations/components/token-chart';
import { DatePicker } from '@/components/shared/date-picker';
import { useState } from 'react';
import { useResource } from '@/lib/api/use-resource';
import { api } from '@/lib/api/client';
import { ErrorBox, Loading, PageHeader, Pagination } from '@/components/shared';
import { normalizeSearchText } from '@/lib/format/search-text';
import '@/features/operations/insights.css';

const basic = {
  limit: 'Lượt tối đa mỗi kỳ',
  minutes: 'Thời lượng mỗi kỳ (phút)',
  daily: 'Lượt / ngày',
  tokens: 'Token / ngày',
};
const more = {
  formLimit: 'Tạo mẫu · lượt / kỳ',
  formDaily: 'Tạo mẫu · lượt / ngày',
  formOutput: 'Tạo mẫu · token đầu ra',
  fillLimit: 'Điền đơn · lượt / kỳ',
  fillDaily: 'Điền đơn · lượt / ngày',
  fillOutput: 'Điền đơn · token đầu ra',
  timeout: 'Chờ tối đa (giây)',
  warning: 'Cảnh báo (%)',
  inputPrice: 'USD / triệu token vào',
  outputPrice: 'USD / triệu token ra',
  budget: 'Ngân sách tháng (USD)',
};
type Base = Record<keyof typeof basic, number> & { enabled: boolean };
type Rule = Base & { kind: 'role' | 'user'; id: string; until: string };
type Policy = { strict?: boolean } & Base &
  Record<keyof typeof more, number> & { overrides: Rule[] };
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
  assignment: { userId: string; organizationalUnit: { name: string } };
};
type Report = {
  feedback?: { feature: string; action: string; _count: number }[];
  settings: Policy;
  revision: number;
  model: string;
  groups: Group[];
  logs: Log[];
  spent: number | null;
  roles: { id: string; name: string }[];
  users: { id: string; fullName: string; employeeCode: string }[];
};
const statuses: Record<string, string> = {
  OK: 'Thành công',
  ERROR: 'Lỗi dịch vụ',
  INVALID: 'Phản hồi lỗi',
  LIMIT: 'Vượt giới hạn',
  DISABLED: 'Đã tắt',
  PENDING: 'Chưa có kết quả',
  BLOCKED: 'Bị chặn',
  TIMEOUT: 'Quá thời gian',
};
const limits: Record<string, number> = {
  minutes: 1440,
  limit: 10000,
  formOutput: 8192,
  fillOutput: 2048,
  timeout: 120,
  warning: 100,
};
function QuotaPicker({
  options,
  term,
  setTerm,
  label,
  add,
}: {
  options: [string, string][];
  term: string;
  setTerm: (value: string) => void;
  label: string;
  add: (id: string) => void;
}) {
  const [open, show] = useState(false);
  const [index, highlight] = useState(-1);
  const close = () => {
    show(false);
    highlight(-1);
  };
  const choose = (id: string) => {
    close();
    add(id);
  };
  return (
    <div className="quota-picker">
      <label htmlFor="quota-term">{label}</label>
      <input
        id="quota-term"
        type="search"
        role="combobox"
        autoComplete="off"
        aria-expanded={open}
        placeholder="Tìm và chọn để thêm hạn mức"
        aria-controls="quota-options"
        aria-autocomplete="list"
        aria-activedescendant={open && options[index] ? 'quota-' + index : undefined}
        value={term}
        onFocus={() => show(true)}
        onClick={() => show(true)}
        onBlur={close}
        onChange={(e) => {
          highlight(-1);
          setTerm(e.target.value);
          show(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            if (open && options[index]) choose(options[index][0]);
          }
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
            e.preventDefault();
            show(true);
            const next =
              index < 0
                ? e.key === 'ArrowDown'
                  ? 0
                  : options.length - 1
                : (index + options.length + (e.key === 'ArrowDown' ? 1 : -1)) % options.length;
            highlight(next);
            requestAnimationFrame(() =>
              document.getElementById('quota-' + next)?.scrollIntoView({ block: 'nearest' }),
            );
          }
        }}
      />
      <div role="listbox" aria-label={label} id="quota-options" hidden={!open || !options.length}>
        {options.map(([id, name], i) => (
          <div
            key={id}
            role="option"
            aria-selected={index === i}
            id={'quota-' + i}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(id)}
          >
            {name}
          </div>
        ))}
      </div>
    </div>
  );
}
const tabs = ['Tổng quan', 'Cấu hình', 'Hạn mức riêng', 'Nhật ký'];
function fields<T extends Base>(
  obj: T,
  labels: Partial<Record<keyof T, string>>,
  update: (v: T) => void,
) {
  return (
    <div className="ins-fields">
      {(Object.keys(labels) as (keyof T & string)[]).map((key) => {
        const money = ['inputPrice', 'outputPrice', 'budget'].includes(key);
        return (
          <label key={key}>
            {labels[key]}
            <input
              type="number"
              required
              min={money ? 0 : 1}
              max={limits[key] ?? 100000000}
              step={money ? 'any' : 1}
              value={Number(obj[key]) || (obj[key] === 0 ? 0 : '')}
              onChange={(e) => update({ ...obj, [key]: e.target.valueAsNumber })}
            />
          </label>
        );
      })}
    </div>
  );
}
function toggle(v: boolean, change: (v: boolean) => void, label: string) {
  return (
    <label className="ins-toggle">
      <input type="checkbox" checked={v} onChange={(e) => change(e.target.checked)} />
      {label}
    </label>
  );
}
export default function AI() {
  const [tab, setTab] = useState(0),
    [days, setDays] = useState('30'),
    [page, setPage] = useState(1);
  const res = useResource<Report>('usage/ai?days=' + days + '&page=' + page);
  const [draft, setDraft] = useState<{ settings: Policy; revision: number } | null>(null),
    [msg, setMsg] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<'user' | 'role'>('user'),
    [term, setTerm] = useState('');
  if (!res.data) return res.error ? <ErrorBox message={res.error} /> : <Loading />;
  const data = res.data,
    config = draft?.settings ?? data.settings;
  const change = (settings: Policy) => {
    setDraft({ settings, revision: draft?.revision ?? data.revision });
    setMsg('');
  };
  const people = new Map(data.users.map((u) => [u.id, u.fullName + ' · ' + u.employeeCode]));
  const roles = new Map(data.roles.map((r) => [r.id, r.name]));
  const sum = (rows: Group[], field: 'calls' | 'input' | 'output' | 'total' | 'cost') =>
    rows.reduce((s, r) => s + (r[field] ?? 0), 0);
  const groups = data.groups,
    actual = groups.filter((g) => !['LIMIT', 'DISABLED'].includes(g.status));
  const calls = sum(actual, 'calls'),
    success = sum(
      actual.filter((g) => g.status === 'OK'),
      'calls',
    );
  const options = [...(kind === 'user' ? people : roles)].filter(
    ([id, name]) =>
      !config.overrides.some((o) => o.id === id && o.kind === kind) &&
      normalizeSearchText(name).includes(normalizeSearchText(term)),
  );
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const todayUsage = new Map<string, { calls: number; total: number }>();
  for (const g of actual)
    if (g.day === today) {
      const prev = todayUsage.get(g.userId) ?? { calls: 0, total: 0 };
      todayUsage.set(g.userId, { calls: prev.calls + g.calls, total: prev.total + g.total });
    }
  const counts = new Map<string, number>();
  for (const g of actual) counts.set(g.userId, (counts.get(g.userId) ?? 0) + g.total);
  const daily = new Map<string, number>();
  for (const g of actual) daily.set(g.day, (daily.get(g.day) ?? 0) + g.total);
  const fmt = (value: number) => value.toLocaleString('vi-VN');
  const timeline = Array.from({ length: Number(days) }, (_, index) => {
    const day = new Date(Date.parse(today) - (Number(days) - index - 1) * 86400000).toISOString().slice(0, 10);
    return { day, count: daily.get(day) ?? 0 };
  });
  const bars = (items: [string, number][]) =>
    items.length ? (
      items.map(([key, n]) => (
        <div className="ins-bar" key={key}>
          <span>{people.get(key) ?? key}</span>
          <progress aria-label={people.get(key) ?? key} value={n} max={Math.max(1, ...items.map((i) => i[1]))} />
          <b>{fmt(n)}</b>
        </div>
      ))
    ) : (
      <p>Chưa phát sinh dữ liệu.</p>
    );
  return (
    <div className="insights">
      <PageHeader hideTitle title="Quản lý AI" />
      <div className="ins-line">
        {tabs.map((label, i) => (
          <button
            className="button"
            aria-pressed={tab === i}
            key={label}
            onClick={() => {
              setTab(i);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
        {(tab === 0 || tab === 3) && (
          <select
            aria-label="Khoảng báo cáo"
            className="button"
            value={days}
            onChange={(e) => {
              setDays(e.target.value);
              setPage(1);
            }}
          >
            {[1, 7, 30, 90].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? 'Hôm nay' : n + ' ngày qua'}
              </option>
            ))}
          </select>
        )}
        <button
          disabled={!!draft || busy}
          className="button"
          style={{ marginInlineStart: tab === 1 || tab === 2 ? 'auto' : undefined }}
          onClick={res.reload}
        >
          Làm mới
        </button>
      </div>
      <ErrorBox message={error || res.error} />
      {msg && (
        <div className="panel" role="status">
          {msg}
        </div>
      )}
      {tab === 0 && (
        <>
          <section className="panel ai-model">
            <div className="ins-line">
              <h2>{data.model}</h2>
              <span className="tag">{data.settings.enabled ? 'Đang bật' : 'Đã tắt'}</span>
              <button className="button" onClick={() => setTab(1)}>Xem cấu hình</button>
            </div>
            {data.settings.budget > 0 && data.spent !== null ? (
              <>
                <progress aria-label="Ngân sách đã dùng trong tháng" max={data.settings.budget} value={data.spent} />
                <p>
                  {data.spent >= (data.settings.budget * data.settings.warning) / 100
                    ? 'Cảnh báo ngân sách · '
                    : ''}
                  Tháng này {data.spent.toFixed(5)} / {data.settings.budget} USD
                </p>
              </>
            ) : null}
          </section>
          <section className="panel ins-numbers">
            {[
              ['Lượt gọi', fmt(calls), 'Tạo mẫu ' + sum(actual.filter(g => g.feature === 'form'),'calls') + ' · Điền đơn ' + sum(actual.filter(g => g.feature === 'fill'),'calls')],
              ['Tổng token', fmt(sum(actual,'total')), 'Vào ' + fmt(sum(actual,'input')) + ' · Ra ' + fmt(sum(actual,'output'))],
              ['Tỷ lệ thành công', calls ? Math.round(100 * success / calls) + '%' : '—', calls ? fmt(success) + ' / ' + fmt(calls) + ' lượt gọi' : 'Chưa có lượt gọi'],
              ['Bị chặn', fmt(sum(groups,'calls') - calls), 'Vượt hạn mức ' + sum(groups.filter(g=>g.status==='LIMIT'),'calls') + ' · AI tắt ' + sum(groups.filter(g=>g.status==='DISABLED'),'calls')],
            ].map(([title,n,hint]) => <div key={title}>{title}<strong>{n}</strong><small>{hint}</small></div>)}
          </section>
          <TokenChart timeline={timeline} input={sum(actual,'input')} output={sum(actual,'output')} calls={calls} />
          {!!calls && (
            <div className="ins-grid">
              <section className="panel">
                <details open><summary>Xem số liệu từng ngày</summary><div className="table-scroll"><table>
                  <thead><tr><th>Ngày</th><th>Token</th></tr></thead>
                  <tbody>{timeline.map(d=><tr key={d.day}><td>{d.day.split('-').reverse().join('/')}</td><td>{fmt(d.count)}</td></tr>)}</tbody>
                </table></div></details>
              </section>
              <section className="panel">
                <h2>Nhân viên dùng nhiều token nhất</h2>
                {bars([...counts].sort((a,b)=>b[1]-a[1]).slice(0,10))}
              </section>
            </div>
          )}
          <section className="panel ins-line">
            {actual.some(g=>g.cost !== null) ? <b>Chi phí ước tính trong kỳ · {sum(actual,'cost').toFixed(5)} USD</b> :
              <span>{data.settings.inputPrice || data.settings.outputPrice ? 'Chưa có chi phí trong kỳ.' : 'Chưa thiết lập đơn giá. Chi phí được tính từ khi có đơn giá.'}</span>}
            <button className="button" onClick={()=>setTab(1)}>Đơn giá và ngân sách</button>
          </section>
          {!!(calls || data.feedback?.length) && <section className="panel">
              <h2>Phản hồi trong kỳ</h2>
              {['form', 'fill'].map((k) => {
                const count = (a: string) =>
                  data.feedback?.find((f) => f.feature === k && f.action === a)?._count ?? 0;
                return (
                  <p key={k}>
                    {k === 'form' ? 'Tạo mẫu' : 'Điền đơn'} · {count('positive')} hữu ích ·{' '}
                    {count('negative')} chưa hữu ích · {count('apply')} lượt áp dụng
                  </p>
                );
              })}
          </section>}
          {!!calls && <section className="panel">
            <h2>Sử dụng hôm nay</h2>
            {todayUsage.size ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Nhân viên</th>
                      <th>Lượt gọi</th>
                      <th>Token</th>
                      <th>Hạn mức cá nhân</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...todayUsage]
                      .sort((a, b) => b[1].total - a[1].total)
                      .map(([id, val]) => {
                        const rule = data.settings.overrides.find(
                          (o) => o.kind === 'user' && o.id === id && (!o.until || o.until >= today),
                        );
                        return (
                          <tr key={id}>
                            <td>{people.get(id)}</td>
                            <td>{val.calls}</td>
                            <td>{val.total}</td>
                            <td>
                              {!rule
                                ? 'Theo vai trò hoặc mặc định'
                                : rule.enabled
                                  ? rule.daily + ' lượt · ' + rule.tokens + ' token'
                                  : 'Đã tắt'}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>Chưa có lượt gọi hôm nay.</p>
            )}
          </section>}
        </>
      )}
      {(tab === 1 || tab === 2) && (
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!draft) return;
            setBusy(true);
            setError('');
            try {
              await api('usage/ai', 'POST', draft);
              setDraft(null);
              setMsg('Đã lưu cấu hình AI.');
              res.reload();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy} style={{ border: 0, padding: 0, minWidth: 0 }}>
            {tab === 1 ? (
              <>
                <h2>Hạn mức chung cho mỗi tài khoản</h2>
                {toggle(
                  config.enabled,
                  (v) => change({ ...config, enabled: v }),
                  'Bật AI toàn hệ thống',
                )}
                {fields(config, basic, change)}
                <p>
                  Mỗi người xử lý một yêu cầu AI tại một thời điểm. Hạn mức ngày đặt lại lúc 0 giờ
                  Việt Nam. Khi token thực tế đạt ngưỡng, hệ thống chặn lượt tiếp theo.
                </p>
                <h2>Giới hạn theo chức năng và chi phí</h2>
                <p>
                  Mỗi kỳ kéo dài {config.minutes || 0} phút. Giới hạn đầu ra tối đa 8.192 token cho tạo mẫu và
                  2.048 cho điền đơn.
                </p>
                <details>
                  <summary>Cách tính chi phí</summary>
                  <p>
                    Giá 0 cho cả hai chiều nghĩa là chưa tính phí. Chế độ khóa cần ngân sách và cả
                    hai đơn giá dương. Hệ thống ước tính đầu vào theo số byte, giữ trước chi phí đầu
                    ra tối đa và đối soát khi có số liệu thực.
                  </p>
                </details>
                {toggle(
                  !!config.strict,
                  (v) => change({ ...config, strict: v }),
                  'Chặn yêu cầu dự kiến vượt ngân sách tháng hoặc hạn mức token ngày',
                )}
                <h3>Tạo mẫu đơn</h3>
                {fields(
                  config,
                  {
                    formLimit: 'Lượt / kỳ',
                    formDaily: 'Lượt / ngày',
                    formOutput: 'Token đầu ra / lượt',
                  },
                  change,
                )}
                <h3>Điền đơn</h3>
                {fields(
                  config,
                  {
                    fillLimit: 'Lượt / kỳ',
                    fillDaily: 'Lượt / ngày',
                    fillOutput: 'Token đầu ra / lượt',
                  },
                  change,
                )}
                <h3>Chi phí và ngân sách</h3>
                {fields(
                  config,
                  {
                    inputPrice: more.inputPrice,
                    outputPrice: more.outputPrice,
                    budget: more.budget,
                  },
                  change,
                )}
                <h3>Thời gian chờ và cảnh báo</h3>
                {fields(config, { timeout: more.timeout, warning: more.warning }, change)}
              </>
            ) : (
              <>
                <h2>Hạn mức theo nhân viên hoặc vai trò</h2>
                <p><b>Mặc định</b> · {config.limit} lượt trong {config.minutes} phút · {config.daily} lượt/ngày · {fmt(config.tokens)} token/ngày</p>
                <p>
                  Ưu tiên nhân viên, sau đó vai trò, cuối cùng là mặc định. Nếu có nhiều vai trò,
                  mọi giới hạn tương ứng đều áp dụng. Giới hạn theo chức năng vẫn có hiệu lực.
                </p>
                <div className="ins-line">
                  <label>
                    Đối tượng
                    <select
                      value={kind}
                      onChange={(e) => {
                        setKind(e.target.value as typeof kind);
                        setTerm('');
                      }}
                    >
                      <option value="user">Nhân viên</option>
                      <option value="role">Vai trò</option>
                    </select>
                  </label>
                  <QuotaPicker
                    key={kind}
                    label={kind === 'user' ? 'Tìm theo tên hoặc mã' : 'Tìm theo tên vai trò'}
                    options={options}
                    term={term}
                    setTerm={setTerm}
                    add={(id) => {
                      setTerm('');
                      const { limit, minutes, daily, tokens } = config;
                      change({
                        ...config,
                        overrides: [
                          { kind, id, limit, minutes, daily, tokens, enabled: true, until: '' },
                          ...config.overrides,
                        ],
                      });
                    }}
                  />
                </div>
                {!options.length && (
                  <p role="status">
                    {term.trim()
                      ? kind === 'user'
                        ? 'Không tìm thấy nhân viên có thể thêm.'
                        : 'Không tìm thấy vai trò có thể thêm.'
                      : 'Tất cả đối tượng đã có hạn mức riêng.'}
                  </p>
                )}
                {config.overrides.map((o, i) => {
                  const update = (v: Rule) =>
                    change({
                      ...config,
                      overrides: config.overrides.map((x, j) => (i === j ? v : x)),
                    });
                  const used = actual.filter((g) => g.day === today && g.userId === o.id);
                  return (
                    <section key={o.kind + o.id}>
                      <hr />
                      <h3>
                        {(o.kind === 'user' ? people : roles).get(o.id) ??
                          'Đối tượng không còn hoạt động'}
                      </h3>
                      {o.kind === 'user' && (
                        <p>
                          Hôm nay {sum(used, 'calls')} lượt · {sum(used, 'total')} token
                        </p>
                      )}
                      <div className="ins-line">
                        {toggle(o.enabled, (v) => update({ ...o, enabled: v }), 'Cho phép AI')}
                        <div className="report-date">
                          <label htmlFor={'quota-until-' + i}>Áp dụng đến hết ngày</label>
                          <DatePicker
                            id={'quota-until-' + i}
                            value={o.until}
                            onChange={(until) => update({ ...o, until })}
                          />
                        </div>
                        <button
                          type="button"
                          className="button"
                          onClick={() =>
                            change({
                              ...config,
                              overrides: config.overrides.filter((x) => o !== x),
                            })
                          }
                        >
                          Bỏ hạn mức riêng
                        </button>
                      </div>
                      {fields(o, basic, update)}
                    </section>
                  );
                })}
              </>
            )}
            {draft && <div className="ins-line ai-save">
              <button className="button primary" disabled={!draft}>
                Lưu cấu hình
              </button>
              <button
                className="button"
                type="button"
                disabled={!draft}
                onClick={() => {
                  setDraft(null);
                  setError('');
                  res.reload();
                }}
              >
                Hủy thay đổi
              </button>
              {draft && <span>Chưa lưu</span>}
            </div>}
          </fieldset>
        </form>
      )}
      {tab === 3 && (
        <section className="panel">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    'Thời điểm',
                    'Nhân viên',
                    'Chức năng',
                    'Token vào / ra',
                    'Tổng',
                    'Thời lượng (ms)',
                    'Kết quả',
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.logs.map((l) => (
                  <tr key={l.id}>
                    <td>{new Date(l.started).toLocaleString('vi-VN')}</td>
                    <td>
                      {people.get(l.assignment.userId)}
                      <br />
                      {l.assignment.organizationalUnit.name}
                    </td>
                    <td>
                      {l.feature === 'form' ? 'Tạo mẫu' : 'Điền đơn'}
                      <br />
                      {l.model}
                    </td>
                    <td>
                      {l.input ?? '—'} / {l.output ?? '—'}
                    </td>
                    <td>{l.total ?? '—'}</td>
                    <td>{l.duration ?? '—'}</td>
                    <td>{statuses[l.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.logs.length && <p>Chưa có lượt sử dụng trong kỳ này. Hãy thử chọn khoảng thời gian khác.</p>}
          {sum(groups,'calls') > 25 && <Pagination page={page} pageSize={25} total={sum(groups, 'calls')} onChange={setPage} />}
        </section>
      )}
    </div>
  );
}
