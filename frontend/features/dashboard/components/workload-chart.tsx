'use client';

import { useId, useState, type ReactNode } from 'react';
import { TbChartBar, TbChartLine } from 'react-icons/tb';
import styles from './dashboard.module.css';

type Activity = {
  byMonth: { month: string; count: number }[];
  byWeek?: { week: string; count: number }[];
  approvalRate: number;
  averageHours: number;
  completedSamples?:number;
};
const number = (value: number) => new Intl.NumberFormat('vi-VN').format(value);
const shortDate = (date: Date) =>
  new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(
    date,
  );

export function WorkloadChart({ activity }: { activity: Activity }) {
  const [period, setPeriod] = useState<'month' | 'week'>('month');
  const buckets =
    period === 'month'
      ? activity.byMonth.map(({ month, count }) => ({
          key: month,
          count,
          label: `T${Number(month.slice(5))}`,
          detail: `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`,
        }))
      : (activity.byWeek ?? []).map(({ week, count }) => {
          const start = new Date(week + 'T00:00:00Z');
          const end = new Date(start.getTime() + 6 * 86_400_000);
          return {
            key: week,
            count,
            label: shortDate(start),
            detail: `${shortDate(start)} – ${shortDate(end)} (${start.getUTCFullYear()})`,
          };
        });

  return (
    <TrendChart
      title="Số yêu cầu đã gửi"
      caption={`6 ${period === 'week' ? 'tuần' : 'tháng'} gần nhất`}
      unit="yêu cầu"
      totalLabel="YÊU CẦU ĐƯỢC GỬI"
      scope={`Trong 6 ${period === 'week' ? 'tuần' : 'tháng'} gần nhất · Phạm vi truy cập của bạn`}
      buckets={buckets}
      period={period}
      onPeriod={setPeriod}
    >
      <dl className={styles.metrics}>
        <div>
          <dt>Tỷ lệ chấp thuận</dt>
          <dd>{activity.completedSamples===0?'—':activity.approvalRate+'%'}</dd>
        </div>
        <div>
          <dt>Xử lý trung bình</dt>
          <dd>
            {activity.completedSamples===0 ? '—' : activity.averageHours<1
              ? (activity.averageHours<1/60 ? 'Dưới 1 phút' : number(Math.round(activity.averageHours*60))+' phút')
              : number(Math.round(activity.averageHours*10)/10)+' giờ'}
          </dd>
        </div>
      </dl>
      <span className={styles.metricScope}>Từ lần gửi gần nhất đến khi duyệt hoặc từ chối · {activity.completedSamples??0} đơn của tôi</span>
    </TrendChart>
  );
}

export type TrendBucket = {key: string; count: number; label: string; detail: string};
type TrendProps = {
  title: string;
  caption: string;
  unit: string;
  totalLabel: string;
  scope: string;
  buckets: TrendBucket[];
  period: 'month' | 'week';
  onPeriod: (period: 'month' | 'week') => void;
  children: ReactNode;
};

export function TrendChart({title, caption, unit, totalLabel, scope, buckets, period, onPeriod, children}: TrendProps) {
  const [mode, setMode] = useState<'line' | 'bar'>('line');
  const [active, setActive] = useState<number | null>(null);
  const gradient = useId().replaceAll(':', '');
  const titleId = 'trend-' + gradient;
  const step = Math.max(1, Math.ceil(Math.max(1, ...buckets.map((b) => b.count)) / 4));
  const ceiling = step * 4;
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const points = buckets.map((bucket, index) => ({
    x: ((index + 0.5) / buckets.length) * 600,
    y: 240 - (bucket.count / ceiling) * 240,
  }));
  const line = points
    .map((point, index) => {
      if (!index) return `M ${point.x} ${point.y}`;
      const previous = points[index - 1];
      const mid = (previous.x + point.x) / 2;
      return `C ${mid} ${previous.y}, ${mid} ${point.y}, ${point.x} ${point.y}`;
    })
    .join(' ');
  const area = points.length ? `${line} L ${points.at(-1)!.x} 240 L ${points[0].x} 240 Z` : '';

  return (
    <section className={styles.rhythm} aria-labelledby={titleId}>
      <div className={styles.chartHeading}>
        <div>
          <h2 id={titleId}>{title}</h2>
          <div className={styles.chartCaption}>
            <span className={styles.legendDot} aria-hidden="true" />
            <span>{caption}</span>
            {period === 'week' && <span>· Tuần bắt đầu thứ Hai</span>}
          </div>
        </div>
        <div className={styles.chartControls}>
          <div className={styles.segmented} role="group" aria-label="Loại biểu đồ">
            <button type="button" aria-pressed={mode === 'line'} onClick={() => setMode('line')}>
              <TbChartLine size={17} aria-hidden="true" /> Đường
            </button>
            <button type="button" aria-pressed={mode === 'bar'} onClick={() => setMode('bar')}>
              <TbChartBar size={17} aria-hidden="true" /> Cột
            </button>
          </div>
          <div className={styles.segmented} role="group" aria-label="Khoảng thời gian">
            <button
              type="button"
              aria-pressed={period === 'week'}
              onClick={() => {
                onPeriod('week');
                setActive(null);
              }}
            >
              Tuần
            </button>
            <button
              type="button"
              aria-pressed={period === 'month'}
              onClick={() => {
                onPeriod('month');
                setActive(null);
              }}
            >
              Tháng
            </button>
          </div>
        </div>
      </div>
      <div className={styles.chartLayout}>
        <div className={styles.plot}>
          <div className={styles.chartGrid} aria-hidden="true">
            {[4, 3, 2, 1, 0].map((tick) => (
              <div key={tick}>
                <span>{number(tick * step)}</span>
                <i />
              </div>
            ))}
          </div>
          <div className={styles.interactivePlot}>
            <svg
              className={styles.chartSvg}
              viewBox="0 0 600 240"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={`${gradient}-area`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" stopOpacity=".22" />
                  <stop offset="100%" stopColor="var(--primary)" stopOpacity=".025" />
                </linearGradient>
                <linearGradient id={`${gradient}-bar`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" />
                  <stop offset="100%" stopColor="var(--primary)" stopOpacity=".38" />
                </linearGradient>
              </defs>
              {mode === 'line' ? (
                <>
                  <path d={area} fill={`url(#${gradient}-area)`} />
                  <path
                    d={line}
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  {points.map((point, index) => (
                    <g key={buckets[index].key}>
                      {(active === index || index === points.length - 1) && (
                        <ellipse
                          cx={point.x}
                          cy={point.y}
                          rx="10"
                          ry="10"
                          fill="var(--primary)"
                          opacity=".12"
                        />
                      )}
                      <ellipse
                        cx={point.x}
                        cy={point.y}
                        rx={active === index ? 5 : 4}
                        ry={active === index ? 5 : 4}
                        fill="var(--cloud-panel)"
                        stroke="var(--primary)"
                        strokeWidth="2.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  ))}
                </>
              ) : (
                points.map((point, index) => {
                  const width = Math.min(58, (600 / points.length) * 0.62);
                  return (
                    <rect
                      key={buckets[index].key}
                      x={point.x - width / 2}
                      y={point.y}
                      width={width}
                      height={240 - point.y}
                      rx="8"
                      fill={`url(#${gradient}-bar)`}
                      opacity={active === null || active === index ? 1 : 0.55}
                    />
                  );
                })
              )}
              {active !== null && points[active] && (
                <line
                  x1={points[active].x}
                  y1="0"
                  x2={points[active].x}
                  y2="240"
                  stroke="var(--primary)"
                  strokeOpacity=".24"
                  strokeDasharray="4 5"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
            <div
              className={styles.plotTargets}
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, buckets.length)}, minmax(0, 1fr))`,
              }}
            >
              {buckets.map((bucket, index) => (
                <button
                  type="button"
                  key={bucket.key}
                  className={styles.plotTarget}
                  aria-label={`${bucket.detail}: ${number(bucket.count)} ${unit}`}
                  onMouseEnter={() => setActive(index)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive(index)}
                >
                  <span
                    className={styles.pointValue}
                    style={{ bottom: `calc(${(bucket.count / ceiling) * 100}% + 12px)` }}
                  >
                    {number(bucket.count)}
                  </span>
                  <span className={styles.axisLabel}>{bucket.label}</span>
                </button>
              ))}
            </div>
            {active !== null && buckets[active] && (
              <div
                className={styles.chartTooltip}
                role="status"
                style={{
                  left: `${Math.max(25, Math.min(75, ((active + 0.5) / buckets.length) * 100))}%`,
                }}
              >
                <span>{buckets[active].detail}</span>
                <strong>{number(buckets[active].count)} {unit}</strong>
              </div>
            )}
            {buckets.length === 0 && (
              <p className={styles.chartEmpty}>
                Chưa có dữ liệu theo {period === 'week' ? 'tuần' : 'tháng'}.
              </p>
            )}
          </div>
        </div>
        <div className={styles.chartFacts}>
          <span className={styles.eyebrow}>{totalLabel}</span>
          <strong className={styles.chartTotal} aria-live="polite">
            {number(total)}
          </strong>
          <span className={styles.chartScope}>
            {scope}
          </span>
          {children}
        </div>
      </div>
    </section>
  );
}
